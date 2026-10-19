import { env, createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, it, expect, beforeAll } from "vitest";
import worker from "../src";

const TOKEN_A = "a".repeat(64);
const TOKEN_B = "b".repeat(64);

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
      `CREATE TABLE IF NOT EXISTS workspaces (
        user_id INTEGER PRIMARY KEY,
        rev INTEGER NOT NULL DEFAULT 0,
        tasks_json TEXT NOT NULL DEFAULT '[]',
        goals_json TEXT NOT NULL DEFAULT '[]',
        review_json TEXT NOT NULL DEFAULT '{}',
        data_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    )
    .run();

  const existing = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username IN ('ws_a','ws_b')")
    .all();
  for (const user of existing.results) {
    await env.yunxu_db.prepare("DELETE FROM workspaces WHERE user_id = ?").bind(user.id).run();
    await env.yunxu_db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id).run();
    await env.yunxu_db.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
  }

  await env.yunxu_db
    .prepare("INSERT INTO users (username, password_hash, points) VALUES ('ws_a','x',100)")
    .run();
  await env.yunxu_db
    .prepare("INSERT INTO users (username, password_hash, points) VALUES ('ws_b','x',100)")
    .run();

  const a = await env.yunxu_db.prepare("SELECT id FROM users WHERE username='ws_a'").first();
  const b = await env.yunxu_db.prepare("SELECT id FROM users WHERE username='ws_b'").first();
  await env.yunxu_db.prepare("INSERT INTO sessions (user_id, token) VALUES (?,?)").bind(a.id, TOKEN_A).run();
  await env.yunxu_db.prepare("INSERT INTO sessions (user_id, token) VALUES (?,?)").bind(b.id, TOKEN_B).run();
});

describe("workspace sync", () => {
  const tasksA = [
    {
      id: "t1",
      title: "A task",
      date: "2026-10-19",
      s: "09:00",
      e: "10:00",
      pri: "medium",
      cat: "study",
      done: false,
    },
  ];
  const goalsA = [{ id: "g1", name: "A goal", due: "", p: 0 }];
  const reviewA = { "2026-10-19": { done: "ok", block: "", plan: "" } };

  it("rejects unauthenticated access", async () => {
    const response = await call("/api/workspace");
    expect(response.status).toBe(401);
  });

  it("returns empty workspace for a new user", async () => {
    const response = await call("/api/workspace", { token: TOKEN_A });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.rev).toBe(0);
    expect(data.tasks).toEqual([]);
    expect(data.goals).toEqual([]);
    expect(data.review).toEqual({});
  });

  it("creates workspace with baseRev 0", async () => {
    const response = await call("/api/workspace", {
      method: "PUT",
      token: TOKEN_A,
      body: {
        baseRev: 0,
        tasks: tasksA,
        goals: goalsA,
        review: reviewA,
        data: { health: { ex: [{ d: "2026-10-19", t: "跑步", m: 30 }] }, habits: [], notes: [] },
      },
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.success).toBe(true);
    expect(data.rev).toBe(1);
  });

  it("reads back the saved workspace", async () => {
    const response = await call("/api/workspace", { token: TOKEN_A });
    const data = await response.json();
    expect(data.rev).toBe(1);
    expect(data.tasks[0].title).toBe("A task");
    expect(data.goals[0].name).toBe("A goal");
    expect(data.review["2026-10-19"].done).toBe("ok");
    expect(data.data.health.ex[0].m).toBe(30);
  });

  it("rejects a stale baseRev with 409", async () => {
    const response = await call("/api/workspace", {
      method: "PUT",
      token: TOKEN_A,
      body: { baseRev: 0, tasks: [], goals: [], review: {} },
    });
    expect(response.status).toBe(409);
    const data = await response.json();
    expect(data.code).toBe("version_conflict");
    expect(data.rev).toBe(1);
  });

  it("keeps users isolated", async () => {
    const bResponse = await call("/api/workspace", { token: TOKEN_B });
    const bData = await bResponse.json();
    expect(bData.rev).toBe(0);
    expect(bData.tasks).toEqual([]);

    const aResponse = await call("/api/workspace", { token: TOKEN_A });
    const aData = await aResponse.json();
    expect(aData.rev).toBe(1);
    expect(aData.tasks[0].title).toBe("A task");
  });

  it("updates with the current rev", async () => {
    const updated = [{ ...tasksA[0], done: true }];
    const response = await call("/api/workspace", {
      method: "PUT",
      token: TOKEN_A,
      body: { baseRev: 1, tasks: updated, goals: goalsA, review: reviewA },
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.rev).toBe(2);
  });

  it("rejects invalid payload", async () => {
    const response = await call("/api/workspace", {
      method: "PUT",
      token: TOKEN_A,
      body: { baseRev: 2, tasks: "bad", goals: [], review: {} },
    });
    expect(response.status).toBe(400);
  });

  it("supports clearing the snapshot", async () => {
    const response = await call("/api/workspace", {
      method: "PUT",
      token: TOKEN_A,
      body: { baseRev: 2, tasks: [], goals: [], review: {} },
    });
    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.rev).toBe(3);

    const read = await call("/api/workspace", { token: TOKEN_A });
    const snapshot = await read.json();
    expect(snapshot.tasks).toEqual([]);
    expect(snapshot.goals).toEqual([]);
  });
});
