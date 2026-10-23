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

export { listAdminLogs, recordAdminAction };
