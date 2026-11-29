import assert from "node:assert/strict";
import { startServer } from "./server.mjs";

const { server, port } = await startServer(8123, { ADMIN_USERNAMES: "boss" });
const base = `http://127.0.0.1:${port}/functions/v1/app`;
let passed = 0;

async function call(method, path, { token, body, headers } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => null), headers: res.headers };
}

function ok(name, cond) {
  assert.ok(cond, name);
  passed++;
  console.log(`  ok ${name}`);
}

// 1. 状态
let r = await call("GET", "/api/status");
ok("status 200", r.status === 200 && r.data.status === "running");

// 2. 注册
r = await call("POST", "/api/register", { body: { username: "alice", password: "secret123" } });
ok("register 201 + 100 积分", r.status === 201 && r.data.user.points === 100 && r.data.token);
ok("register 下发 cookie", /yunxu_session=/.test(r.headers.get("set-cookie") || ""));
const alice = r.data.token;

r = await call("POST", "/api/register", { body: { username: "alice", password: "secret123" } });
ok("重复注册拒绝", r.status === 400 && r.data.message === "用户已存在");
r = await call("POST", "/api/register", { body: { username: "x", password: "secret123" } });
ok("短用户名拒绝", r.status === 400);

// 3. 登录
r = await call("POST", "/api/login", { body: { username: "alice", password: "wrong" } });
ok("错误密码拒绝", r.status === 400 && r.data.message === "账号或密码错误");
r = await call("POST", "/api/login", { body: { username: "alice", password: "secret123" } });
ok("登录成功", r.status === 200 && r.data.token);

// 4. me / 未登录
r = await call("GET", "/api/me", { token: alice });
ok("me 返回用户", r.status === 200 && r.data.user.username === "alice");
r = await call("GET", "/api/me");
ok("未登录 401", r.status === 401);

// 5. 工作区读写 + 版本冲突
r = await call("GET", "/api/workspace", { token: alice });
ok("空工作区 rev0", r.status === 200 && r.data.rev === 0 && Array.isArray(r.data.tasks));
r = await call("PUT", "/api/workspace", { token: alice, body: { baseRev: 0, tasks: [{ title: "背单词" }], goals: [], review: {}, data: {} } });
ok("首次写入 rev1", r.status === 200 && r.data.rev === 1);
r = await call("PUT", "/api/workspace", { token: alice, body: { baseRev: 0, tasks: [], goals: [], review: {}, data: {} } });
ok("旧 rev 冲突 409", r.status === 409 && r.data.code === "version_conflict" && r.data.rev === 1);
r = await call("GET", "/api/workspace", { token: alice });
ok("读回任务", r.data.tasks[0].title === "背单词" && r.data.rev === 1);

// 6. 积分奖励与上限
r = await call("POST", "/api/points/change", { token: alice, body: { amount: 2, reason: "完成任务" } });
ok("完成任务 +2", r.status === 200 && r.data.points === 102 && r.data.granted === 2);
r = await call("POST", "/api/points/change", { token: alice, body: { amount: -5, reason: "完成任务" } });
ok("负数拒绝 403", r.status === 403);
r = await call("POST", "/api/points/change", { token: alice, body: { amount: 2, reason: "随便" } });
ok("非法奖励类型 400", r.status === 400);
for (let i = 0; i < 5; i++) {
  r = await call("POST", "/api/points/change", { token: alice, body: { amount: 2, reason: "完成任务" } });
}
ok("每日上限 10 分", r.status === 400 && r.data.message.includes("上限"));
r = await call("GET", "/api/points", { token: alice });
ok("积分流水可查", r.status === 200 && r.data.points === 110 && r.data.logs.length === 5);

// 7. AI 未配置 → 503 且退款
r = await call("POST", "/api/ai/chat", { token: alice, body: { message: "帮我安排明天", context: {} } });
ok("AI 未配置 503", r.status === 503 && r.data.message.includes("未配置"));
r = await call("GET", "/api/points", { token: alice });
ok("失败自动退款", r.data.points === 110);
r = await call("POST", "/api/ai/chat", { body: { message: "hi" } });
ok("AI 未登录 401", r.status === 401);

// 8. 管理员
r = await call("POST", "/api/register", { body: { username: "boss", password: "boss12345" } });
const boss0 = r.data.token;
r = await call("POST", "/api/login", { body: { username: "boss", password: "boss12345" } });
ok("ADMIN_USERNAMES 升级", r.data.user.role === "admin");
const boss = r.data.token;
r = await call("GET", "/api/admin/users", { token: boss });
ok("管理员列用户", r.status === 200 && r.data.users.length === 2);
r = await call("GET", "/api/admin/users", { token: alice });
ok("普通用户 403", r.status === 403);
r = await call("POST", "/api/admin/grant", { token: boss, body: { username: "alice", amount: 50, reason: "管理员发放" } });
ok("发放积分", r.status === 200 && r.data.points === 160);
r = await call("POST", "/api/admin/users/alice", { token: boss, body: { disabled: true } });
ok("禁用用户", r.status === 200 && r.data.disabled === true);
r = await call("GET", "/api/me", { token: alice });
ok("禁用后会话失效", r.status === 401);
r = await call("POST", "/api/admin/users/alice", { token: boss, body: { disabled: false } });
ok("启用用户", r.status === 200);
r = await call("PUT", "/api/admin/ai-config", { token: boss, body: { apiKey: "sk-invalid" } });
ok("非法 Key 拒绝", r.status === 400);
r = await call("PUT", "/api/admin/ai-config", { token: boss, body: { apiKey: "sk-test1234567890abcd", model: "deepseek-chat" } });
ok("AI 配置写入", r.status === 200 && r.data.configured === true && r.data.source === "database");
r = await call("GET", "/api/admin/logs", { token: boss });
ok("管理日志", r.status === 200 && r.data.logs.length >= 3);
r = await call("GET", "/api/admin/point-logs", { token: boss });
ok("积分流水含用户名", r.status === 200 && r.data.logs.some((l) => l.username === "alice"));
r = await call("POST", "/api/register", { body: { username: "carol", password: "carol12345" } });
const carol = r.data.token;
r = await call("DELETE", "/api/admin/users", { token: boss, body: { usernames: ["carol", "boss"] } });
ok("批量删除跳过管理员", r.status === 200 && r.data.deleted.join() === "carol" && r.data.skipped.join() === "boss");
r = await call("GET", "/api/me", { token: carol });
ok("批量删除后会话失效", r.status === 401);
r = await call("DELETE", "/api/admin/users/alice", { token: boss });
ok("删除用户", r.status === 200);
r = await call("GET", "/api/me", { token: alice });
ok("删除后会话失效", r.status === 401);

// 9. 注册限流（同 IP 10 分钟 8 次）
let limited = null;
for (let i = 0; i < 12; i++) {
  const res = await call("POST", "/api/register", { body: { username: `spam${i}`, password: "secret123" }, headers: { "x-forwarded-for": "9.9.9.9" } });
  if (res.status === 429) { limited = res; break; }
}
ok("注册限流 429", limited && limited.data.retryAfter > 0);

// 10. 退出
r = await call("POST", "/api/logout", { token: boss });
ok("退出成功", r.status === 200);
r = await call("GET", "/api/me", { token: boss });
ok("退出后 401", r.status === 401);

// 11. 未知路由
r = await call("GET", "/api/nope");
ok("未知路由 404", r.status === 404);

server.close();
console.log(`\n${passed} 项本地路由检查全部通过`);