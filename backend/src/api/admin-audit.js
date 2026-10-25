import {
  grantPoints as grantPointsBase,
  listUsers as listUsersBase,
  setUserDisabled as setUserDisabledBase,
} from "./admin.js";
import { adminLogStatement, listAdminLogs } from "./admin-logs.js";

async function recordAdminAction(env, admin, action, target, details) {
  try {
    await adminLogStatement(env, admin, action, target, details).run();
  } catch (error) {
    // Logging must not roll back a previously completed administrative action.
    console.error("写入管理员日志失败:", error);
  }
}

export function listUsers(env) {
  return listUsersBase(env);
}

export async function grantPoints(env, admin, targetUsername, amount, reason) {
  const result = await grantPointsBase(
    env,
    admin,
    targetUsername,
    amount,
    reason,
  );
  if (result.success) {
    await recordAdminAction(
      env,
      admin,
      "grant_points",
      result.username || targetUsername,
      `发放 ${result.granted} 积分；${String(reason || "管理员发放").slice(0, 100)}`,
    );
  }
  return result;
}

export async function setUserDisabled(env, admin, username, disabled) {
  const result = await setUserDisabledBase(env, username, disabled);
  if (result.success) {
    await recordAdminAction(
      env,
      admin,
      disabled ? "disable_user" : "enable_user",
      username,
      disabled ? "禁用用户" : "启用用户",
    );
  }
  return result;
}

export async function deleteUser(env, admin, username) {
  const name = String(username || "").trim();
  const target = await env.yunxu_db
    .prepare("SELECT id, role FROM users WHERE username = ?")
    .bind(name)
    .first();
  if (!target) {
    return { success: false, message: "用户不存在", status: 404 };
  }
  if (target.role === "admin") {
    return { success: false, message: "不能删除管理员账号", status: 400 };
  }

  await env.yunxu_db.batch([
    env.yunxu_db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id),
    env.yunxu_db.prepare("DELETE FROM point_logs WHERE user_id = ?").bind(target.id),
    env.yunxu_db.prepare("DELETE FROM workspaces WHERE user_id = ?").bind(target.id),
    env.yunxu_db.prepare("DELETE FROM users WHERE id = ?").bind(target.id),
  ]);

  await recordAdminAction(
    env,
    admin,
    "delete_user",
    name,
    "删除用户、积分流水和工作区数据",
  );
  return { success: true, username: name };
}

export async function deleteUsers(env, admin, usernames) {
  const names = [
    ...new Set(
      (Array.isArray(usernames) ? usernames : [])
        .map((name) => String(name || "").trim())
        .filter(Boolean),
    ),
  ].slice(0, 100);
  if (!names.length) {
    return { success: false, message: "请选择要删除的用户", status: 400 };
  }

  const placeholders = names.map(() => "?").join(",");
  const targets = await env.yunxu_db
    .prepare(
      `SELECT id, username, role FROM users WHERE username IN (${placeholders})`,
    )
    .bind(...names)
    .all();
  const deletable = (targets.results || []).filter(
    (user) => user.role !== "admin",
  );
  const skipped = names.filter(
    (name) => !deletable.some((user) => user.username === name),
  );
  if (!deletable.length) {
    return {
      success: false,
      message: "没有可删除的普通用户",
      skipped,
      status: 400,
    };
  }

  const ids = deletable.map((user) => user.id);
  const idPlaceholders = ids.map(() => "?").join(",");
  await env.yunxu_db.batch([
    env.yunxu_db
      .prepare(`DELETE FROM sessions WHERE user_id IN (${idPlaceholders})`)
      .bind(...ids),
    env.yunxu_db
      .prepare(`DELETE FROM point_logs WHERE user_id IN (${idPlaceholders})`)
      .bind(...ids),
    env.yunxu_db
      .prepare(`DELETE FROM workspaces WHERE user_id IN (${idPlaceholders})`)
      .bind(...ids),
    env.yunxu_db
      .prepare(`DELETE FROM users WHERE id IN (${idPlaceholders})`)
      .bind(...ids),
  ]);

  await recordAdminAction(
    env,
    admin,
    "delete_users",
    `${deletable.length} users`,
    `批量删除：${deletable.map((user) => user.username).join("、")}`,
  );
  return {
    success: true,
    deleted: deletable.map((user) => user.username),
    skipped,
  };
}

export async function listAdminPointLogs(env, limit = 100) {
  const safeLimit = Math.min(2000, Math.max(1, Number(limit) || 100));
  const result = await env.yunxu_db
    .prepare(
      `SELECT point_logs.id,
              users.username,
              point_logs.amount,
              point_logs.reason,
              point_logs.created_at
       FROM point_logs
       JOIN users ON users.id = point_logs.user_id
       ORDER BY point_logs.id DESC
       LIMIT ?`,
    )
    .bind(safeLimit)
    .all();
  return { success: true, logs: result.results };
}

export { listAdminLogs, recordAdminAction };
