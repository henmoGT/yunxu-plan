import {
  env,
  createExecutionContext,
  waitOnExecutionContext,
} from "cloudflare:test";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src";

const USER_TOKEN = "a".repeat(64);

async function call(path, { method = "GET", token, body, headers = {} } = {}) {
  const requestHeaders = { ...headers };
  if (token) requestHeaders.Authorization = `Bearer ${token}`;
  if (body !== undefined) requestHeaders["Content-Type"] = "application/json";
  const request = new Request("http://example.com" + path, {
    method,
    headers: requestHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

beforeAll(async () => {
  await env.yunxu_db.batch([
    env.yunxu_db.prepare(
      `CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'user',
        points INTEGER NOT NULL DEFAULT 0,
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_login TEXT
      )`,
    ),
    env.yunxu_db.prepare(
      `CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token TEXT NOT NULL UNIQUE,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
    ),
    env.yunxu_db.prepare(
      `CREATE TABLE IF NOT EXISTS point_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '管理员发放',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ),
    env.yunxu_db.prepare(
      `CREATE TABLE IF NOT EXISTS rate_limits (
        key TEXT PRIMARY KEY,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL DEFAULT 0
      )`,
    ),
    env.yunxu_db.prepare(
      `CREATE TABLE IF NOT EXISTS ai_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        api_key TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT 'deepseek-chat',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by TEXT
      )`,
    ),
  ]);
});

beforeEach(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify({
                summary: "测试总结",
                findings: [],
                suggestion: "保持执行",
              }),
            },
          },
        ],
      }),
    ),
  );
  await env.yunxu_db.batch([
    env.yunxu_db.prepare("DELETE FROM rate_limits"),
    env.yunxu_db.prepare("DELETE FROM point_logs"),
    env.yunxu_db.prepare("DELETE FROM sessions"),
    env.yunxu_db.prepare("DELETE FROM users")
  ]);
  const inserted = await env.yunxu_db
    .prepare(
      "INSERT INTO users (username, password_hash, points) VALUES ('security_user', 'x', 100)",
    )
    .run();
  await env.yunxu_db
    .prepare("INSERT INTO sessions (user_id, token) VALUES (?, ?)")
    .bind(inserted.meta.last_row_id, USER_TOKEN)
    .run();
  await env.yunxu_db
    .prepare(
      `INSERT INTO ai_config (id, api_key, model)
       VALUES (1, 'sk-security-test-1234567890', 'deepseek-chat')
       ON CONFLICT(id) DO UPDATE SET api_key = excluded.api_key`,
    )
    .run();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("security controls", () => {
  it("does not accept client-controlled AI point deductions", async () => {
    const response = await call("/api/points/change", {
      method: "POST",
      token: USER_TOKEN,
      body: { amount: -2, reason: "AI 数据解读" },
    });
    expect(response.status).toBe(403);
  });

  it("charges AI on the server and sets an HttpOnly cookie on registration", async () => {
    const register = await call("/api/register", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.7" },
      body: { username: "cookie_user", password: "CookiePass-123" },
    });
    expect(register.status).toBe(201);
    expect(register.headers.get("set-cookie")).toContain("HttpOnly");
    expect(register.headers.get("set-cookie")).toContain("SameSite=Strict");

    const ai = await call("/api/ai/analyze", {
      method: "POST",
      token: USER_TOKEN,
      body: { payload: { last7days: [] } },
    });
    expect(ai.status).toBe(200);
    const data = await ai.json();
    expect(data.points).toBe(98);
    const charged = await env.yunxu_db
      .prepare(
        "SELECT amount, reason FROM point_logs WHERE user_id = (SELECT id FROM users WHERE username = 'security_user')",
      )
      .first();
    expect(charged.amount).toBe(-2);
    expect(charged.reason).toBe("AI 数据解读");
  });

  it("limits AI requests per user before spending points", async () => {
    for (let index = 0; index < 6; index += 1) {
      const response = await call("/api/ai/analyze", {
        method: "POST",
        token: USER_TOKEN,
        body: { payload: { last7days: [] } },
      });
      expect(response.status).toBe(200);
    }
    const limited = await call("/api/ai/analyze", {
      method: "POST",
      token: USER_TOKEN,
      body: { payload: { last7days: [] } },
    });
    expect(limited.status).toBe(429);
  });

  it("refunds the server-side AI charge when the model call fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("upstream failed", { status: 500 })),
    );
    const response = await call("/api/ai/analyze", {
      method: "POST",
      token: USER_TOKEN,
      body: { payload: { last7days: [] } },
    });
    expect(response.status).toBe(502);
    const balance = await env.yunxu_db
      .prepare(
        "SELECT points FROM users WHERE username = 'security_user'",
      )
      .first();
    expect(balance.points).toBe(100);
    const net = await env.yunxu_db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS total
         FROM point_logs
         WHERE user_id = (SELECT id FROM users WHERE username = 'security_user')`,
      )
      .first();
    expect(net.total).toBe(0);
  });

  it("limits repeated registration from one client", async () => {
    for (let index = 0; index < 8; index += 1) {
      const response = await call("/api/register", {
        method: "POST",
        headers: { "CF-Connecting-IP": "203.0.113.8" },
        body: {
          username: `bulk_user_${index}`,
          password: "BulkPass-123",
        },
      });
      expect(response.status).toBe(201);
    }
    const limited = await call("/api/register", {
      method: "POST",
      headers: { "CF-Connecting-IP": "203.0.113.8" },
      body: { username: "bulk_user_9", password: "BulkPass-123" },
    });
    expect(limited.status).toBe(429);
  });
});
