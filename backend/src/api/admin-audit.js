import {
  deleteUser as deleteUserBase,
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
  const result = await deleteUserBase(env, username);
  if (result.success) {
    await recordAdminAction(
      env,
      admin,
      "delete_user",
      username,
      "删除用户及其积分流水",
    );
  }
  return result;
}

export async function listAdminPointLogs(env, limit = 100) {
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 100));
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
