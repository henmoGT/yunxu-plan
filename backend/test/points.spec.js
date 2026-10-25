import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, beforeAll } from "vitest";
import worker from "../src";

const TOKEN = "c".repeat(64);

async function call(path, { method = "GET", body } = {}) {
  const headers = { Authorization: `Bearer ${TOKEN}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const request = new Request("http://example.com" + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, env, ctx);
  await waitOnExecutionContext(ctx);
  return response;
}

beforeAll(async () => {
  await env.yunxu_db
    .prepare(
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
    )
    .run();
  await env.yunxu_db
    .prepare(
      `CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token TEXT NOT NULL UNIQUE,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP
      )`,
    )
    .run();
  await env.yunxu_db
    .prepare(
      `CREATE TABLE IF NOT EXISTS point_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        amount INTEGER NOT NULL,
        reason TEXT NOT NULL DEFAULT '管理员发放',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    )
    .run();

  const existing = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username = 'points_a'")
    .first();
  if (existing) {
    await env.yunxu_db.prepare("DELETE FROM point_logs WHERE user_id = ?").bind(existing.id).run();
    await env.yunxu_db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(existing.id).run();
    await env.yunxu_db.prepare("DELETE FROM users WHERE id = ?").bind(existing.id).run();
  }

  await env.yunxu_db
    .prepare("INSERT INTO users (username, password_hash, points) VALUES ('points_a', 'x', 100)")
    .run();
  const user = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username = 'points_a'")
    .first();
  await env.yunxu_db
    .prepare("INSERT INTO sessions (user_id, token) VALUES (?, ?)")
    .bind(user.id, TOKEN)
    .run();
});

describe("points daily cap", () => {
  it("caps daily earned points at 10 across requests", async () => {
    for (let i = 0; i < 5; i++) {
      const response = await call("/api/points/change", {
        method: "POST",
        body: { amount: 2, reason: "完成任务" },
      });
      expect(response.status).toBe(200);
    }

    const blocked = await call("/api/points/change", {
      method: "POST",
      body: { amount: 1, reason: "习惯打卡" },
    });
    expect(blocked.status).toBe(400);
    const data = await blocked.json();
    expect(data.message).toContain("上限");
  });

  it("rejects client-controlled AI point deductions", async () => {
    const response = await call("/api/points/change", {
      method: "POST",
      body: { amount: -2, reason: "AI 对话" },
    });
    expect(response.status).toBe(403);
    const data = await response.json();
    expect(data.message).toContain("服务端");
  });

  it("rejects forged reward amount and reason", async () => {
    const response = await call("/api/points/change", {
      method: "POST",
      body: { amount: 100000, reason: "完成任务" },
    });
    expect(response.status).toBe(400);
  });
});
