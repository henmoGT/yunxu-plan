import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, beforeAll } from "vitest";
import worker from "../src";
import { getRuntimeAiConfig } from "../src/api/ai-config.js";

const ADMIN_TOKEN = "d".repeat(64);
const USER_TOKEN = "e".repeat(64);

async function call(path, { method = "GET", token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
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
      `CREATE TABLE IF NOT EXISTS ai_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        api_key TEXT NOT NULL DEFAULT '',
        model TEXT NOT NULL DEFAULT 'deepseek-chat',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_by TEXT
      )`,
    )
    .run();

  await env.yunxu_db.prepare("DELETE FROM ai_config").run();
  const existing = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username IN ('ai_admin','ai_user')")
    .all();
  for (const user of existing.results) {
    await env.yunxu_db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id).run();
    await env.yunxu_db.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
  }

  await env.yunxu_db
    .prepare(
      "INSERT INTO users (username, password_hash, role) VALUES ('ai_admin', 'x', 'admin')",
    )
    .run();
  await env.yunxu_db
    .prepare(
      "INSERT INTO users (username, password_hash, role) VALUES ('ai_user', 'x', 'user')",
    )
    .run();

  const admin = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username = 'ai_admin'")
    .first();
  const user = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username = 'ai_user'")
    .first();
  await env.yunxu_db
    .prepare("INSERT INTO sessions (user_id, token) VALUES (?, ?)")
    .bind(admin.id, ADMIN_TOKEN)
    .run();
  await env.yunxu_db
    .prepare("INSERT INTO sessions (user_id, token) VALUES (?, ?)")
    .bind(user.id, USER_TOKEN)
    .run();
});

describe("AI relay configuration", () => {
  it("requires an administrator", async () => {
    const anonymous = await call("/api/admin/ai-config");
    expect(anonymous.status).toBe(403);

    const normalUser = await call("/api/admin/ai-config", { token: USER_TOKEN });
    expect(normalUser.status).toBe(403);
  });

  it("starts with no configured provider", async () => {
    const response = await call("/api/admin/ai-config", { token: ADMIN_TOKEN });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.configured).toBe(false);
    expect(data.apiKey).toBeUndefined();
  });

  it("stores the key without returning it to the browser", async () => {
    const testKey = "sk-test-key-1234567890";
    const response = await call("/api/admin/ai-config", {
      method: "PUT",
      token: ADMIN_TOKEN,
      body: { apiKey: testKey, model: "deepseek-chat" },
    });
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toContain(testKey);
    const data = JSON.parse(text);
    expect(data.configured).toBe(true);
    expect(data.source).toBe("database");
    expect(data.apiKey).toBeUndefined();
  });

  it("resolves the stored key for AI calls", async () => {
    const config = await getRuntimeAiConfig(env);
    expect(config.apiKey).toBe("sk-test-key-1234567890");
    expect(config.model).toBe("deepseek-chat");
    expect(config.source).toBe("database");
  });

  it("allows clearing the relay key", async () => {
    const response = await call("/api/admin/ai-config", {
      method: "PUT",
      token: ADMIN_TOKEN,
      body: { clear: true },
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.configured).toBe(false);
  });
});
