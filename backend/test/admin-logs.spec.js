import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src";

const ADMIN_TOKEN = "f".repeat(64);
const USER_TOKEN = "g".repeat(64);
let auditUserId;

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
      `CREATE TABLE IF NOT EXISTS workspaces (
        user_id INTEGER PRIMARY KEY,
        rev INTEGER NOT NULL DEFAULT 0,
        tasks_json TEXT NOT NULL DEFAULT '[]',
        goals_json TEXT NOT NULL DEFAULT '[]',
        review_json TEXT NOT NULL DEFAULT '{}',
        data_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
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
    env.yunxu_db.prepare(
      `CREATE TABLE IF NOT EXISTS admin_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        admin_user_id INTEGER NOT NULL,
        admin_username TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT NOT NULL DEFAULT '',
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ),
  ]);

  await env.yunxu_db.prepare("DELETE FROM admin_logs").run();
  await env.yunxu_db.prepare("DELETE FROM ai_config").run();
  const existing = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username IN ('audit_admin','audit_user')")
    .all();
  for (const user of existing.results) {
    await env.yunxu_db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id).run();
    await env.yunxu_db.prepare("DELETE FROM point_logs WHERE user_id = ?").bind(user.id).run();
    await env.yunxu_db.prepare("DELETE FROM workspaces WHERE user_id = ?").bind(user.id).run();
    await env.yunxu_db.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
  }

  await env.yunxu_db
    .prepare("INSERT INTO users (username, password_hash, role) VALUES ('audit_admin','x','admin')")
    .run();
  await env.yunxu_db
    .prepare("INSERT INTO users (username, password_hash, role) VALUES ('audit_user','x','user')")
    .run();
  const admin = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username='audit_admin'")
    .first();
  const user = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username='audit_user'")
    .first();
  auditUserId = user.id;
  await env.yunxu_db
    .prepare(
      `INSERT INTO workspaces (user_id, rev, tasks_json, goals_json, review_json, data_json)
       VALUES (?, 1, '[]', '[]', '{}', '{}')`,
    )
    .bind(user.id)
    .run();
  await env.yunxu_db
    .prepare("INSERT INTO sessions (user_id, token) VALUES (?,?)")
    .bind(admin.id, ADMIN_TOKEN)
    .run();
  await env.yunxu_db
    .prepare("INSERT INTO sessions (user_id, token) VALUES (?,?)")
    .bind(user.id, USER_TOKEN)
    .run();
});

describe("administrator audit logs", () => {
  it("rejects non-admin access", async () => {
    const response = await call("/api/admin/logs", { token: USER_TOKEN });
    expect(response.status).toBe(403);
    const pointLogs = await call("/api/admin/point-logs", {
      token: USER_TOKEN,
    });
    expect(pointLogs.status).toBe(403);
  });

  it("records points, user status, deletion and AI configuration", async () => {
    const grant = await call("/api/admin/grant", {
      method: "POST",
      token: ADMIN_TOKEN,
      body: { username: "audit_user", amount: 8, reason: "测试奖励" },
    });
    expect(grant.status).toBe(200);

    await env.yunxu_db
      .prepare(
        `WITH RECURSIVE seq(x) AS (
           SELECT 1 UNION ALL SELECT x + 1 FROM seq WHERE x < 150
         )
         INSERT INTO point_logs (user_id, amount, reason)
         SELECT ?, 1, '批量流水测试' FROM seq`,
      )
      .bind(auditUserId)
      .run();
    const pointLogs = await call("/api/admin/point-logs?limit=1000", {
      token: ADMIN_TOKEN,
      method: "GET",
    });
    expect(pointLogs.status).toBe(200);
    const pointData = await pointLogs.json();
    expect(pointData.logs.length).toBeGreaterThan(100);
    expect(pointData.logs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          username: "audit_user",
          amount: 8,
        }),
      ]),
    );

    const disable = await call("/api/admin/users/audit_user", {
      method: "POST",
      token: ADMIN_TOKEN,
      body: { disabled: true },
    });
    expect(disable.status).toBe(200);

    const enable = await call("/api/admin/users/audit_user", {
      method: "POST",
      token: ADMIN_TOKEN,
      body: { disabled: false },
    });
    expect(enable.status).toBe(200);

    const config = await call("/api/admin/ai-config", {
      method: "PUT",
      token: ADMIN_TOKEN,
      body: { apiKey: "sk-audit-key-1234567890", model: "deepseek-chat" },
    });
    expect(config.status).toBe(200);

    const remove = await call("/api/admin/users/audit_user", {
      method: "DELETE",
      token: ADMIN_TOKEN,
    });
    expect(remove.status).toBe(200);
    const workspace = await env.yunxu_db
      .prepare("SELECT COUNT(*) AS count FROM workspaces WHERE user_id = ?")
      .bind(auditUserId)
      .first();
    expect(workspace.count).toBe(0);

    const logs = await call("/api/admin/logs", { token: ADMIN_TOKEN });
    expect(logs.status).toBe(200);
    const data = await logs.json();
    expect(data.logs.map((item) => item.action)).toEqual(
      expect.arrayContaining([
        "grant_points",
        "disable_user",
        "enable_user",
        "delete_user",
        "ai_config_update",
      ]),
    );
    expect(JSON.stringify(data.logs)).not.toContain("sk-audit-key");
  });

  it("deletes a newly registered user after a workspace is created", async () => {
    const registered = await call("/api/register", {
      method: "POST",
      body: {
        username: "del_user_1",
        password: "DeletePass-1234",
      },
    });
    expect(registered.status).toBe(201);
    const account = await registered.json();

    const workspace = await call("/api/workspace", {
      method: "PUT",
      token: account.token,
      body: {
        baseRev: 0,
        tasks: [],
        goals: [],
        review: {},
        data: {},
      },
    });
    expect(workspace.status).toBe(200);

    const removed = await call("/api/admin/users/del_user_1", {
      method: "DELETE",
      token: ADMIN_TOKEN,
    });
    expect(removed.status).toBe(200);

    const session = await call("/api/me", { token: account.token });
    expect(session.status).toBe(401);

    const remaining = await env.yunxu_db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM users WHERE username = 'del_user_1') AS users,
           (SELECT COUNT(*) FROM workspaces WHERE user_id = ?) AS workspaces`,
      )
      .bind(account.user.id)
      .first();
    expect(remaining.users).toBe(0);
    expect(remaining.workspaces).toBe(0);
  });
});
