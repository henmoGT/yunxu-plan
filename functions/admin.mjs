import { rows, one } from "./db.mjs";
import { mutatePoints } from "./points.mjs";
import { recordAdminAction, listAdminLogs } from "./adminlogs.mjs";

export async function listUsers(db) {
  // 云端 SDK 仅支持降序排序且 limit 上限 1000：取回后在 JS 侧反转为注册时间正序
  const users = rows(
    await db
      .from("users")
      .select("id,username,role,points,disabled,created_at,last_login")
      .order("created_at", { ascending: false })
      .limit(1000),
  );
  return { success: true, users: users.reverse() };
}

export async function grantPoints(db, admin, targetUsername, amount, reason) {
  const username = String(targetUsername || "").trim();
  if (!username) return { success: false, message: "请指定要发放的用户", status: 400 };

  const amountNum = Number(amount);
  if (!Number.isInteger(amountNum) || amountNum < 1 || amountNum > 100000) {
    return { success: false, message: "发放数量须为 1-100000 的整数", status: 400 };
  }

  const target = await one(db, "users", "id,username", [["eq", "username", username]]);
  if (!target) return { success: false, message: "用户不存在", status: 404 };

  const note = String(reason || "管理员发放").trim().slice(0, 100);
  const logReason = `${note}（操作人：${admin.username}）`;

  const result = await mutatePoints(db, target.id, amountNum);
  if (!result.ok) {
    return { success: false, message: "积分结算冲突，请稍后重试", status: 409 };
  }
  try {
    rows(
      await db.from("point_logs").insert({
        user_id: target.id,
        amount: amountNum,
        reason: logReason.slice(0, 100),
      }),
    );
  } catch (error) {
    await mutatePoints(db, target.id, -amountNum);
    throw error;
  }

  await recordAdminAction(
    db,
    admin,
    "grant_points",
    target.username,
    `发放 ${amountNum} 积分；${note}`,
  );
  return { success: true, username: target.username, points: result.points, granted: amountNum };
}

export async function setUserDisabled(db, admin, username, disabled) {
  const name = String(username || "").trim();
  const target = await one(db, "users", "id,role", [["eq", "username", name]]);
  if (!target) return { success: false, message: "用户不存在", status: 404 };
  if (target.role === "admin") {
    return { success: false, message: "不能禁用管理员账号", status: 400 };
  }

  rows(await db.from("users").update({ disabled: Boolean(disabled) }).eq("id", target.id));
  await recordAdminAction(
    db,
    admin,
    disabled ? "disable_user" : "enable_user",
    name,
    disabled ? "禁用用户" : "启用用户",
  );
  return { success: true, username: name, disabled: Boolean(disabled) };
}

async function purgeUser(db, userId) {
  rows(await db.from("sessions").delete().eq("user_id", userId));
  rows(await db.from("point_logs").delete().eq("user_id", userId));
  rows(await db.from("workspaces").delete().eq("user_id", userId));
  rows(await db.from("users").delete().eq("id", userId));
}

export async function deleteUser(db, admin, username) {
  const name = String(username || "").trim();
  const target = await one(db, "users", "id,role", [["eq", "username", name]]);
  if (!target) return { success: false, message: "用户不存在", status: 404 };
  if (target.role === "admin") {
    return { success: false, message: "不能删除管理员账号", status: 400 };
  }

  await purgeUser(db, target.id);
  await recordAdminAction(db, admin, "delete_user", name, "删除用户、积分流水和工作区数据");
  return { success: true, username: name };
}

export async function deleteUsers(db, admin, usernames) {
  const names = [
    ...new Set(
      (Array.isArray(usernames) ? usernames : [])
        .map((name) => String(name || "").trim())
        .filter(Boolean),
    ),
  ].slice(0, 100);
  if (!names.length) return { success: false, message: "请选择要删除的用户", status: 400 };

  // 云端 SDK 无 .in()：一次取回用户表后在 JS 侧匹配待删名单
  const all = rows(
    await db
      .from("users")
      .select("id,username,role")
      .order("created_at", { ascending: false })
      .limit(1000),
  );
  const targets = all.filter((user) => names.includes(user.username));
  const deletable = targets.filter((user) => user.role !== "admin");
  const skipped = names.filter(
    (name) => !deletable.some((user) => user.username === name),
  );
  if (!deletable.length) {
    return { success: false, message: "没有可删除的普通用户", skipped, status: 400 };
  }

  const ids = deletable.map((user) => user.id);
  const purge = (table, column) =>
    Promise.all(ids.map(async (id) => rows(await db.from(table).delete().eq(column, id))));
  await purge("sessions", "user_id");
  await purge("point_logs", "user_id");
  await purge("workspaces", "user_id");
  await purge("users", "id");

  await recordAdminAction(
    db,
    admin,
    "delete_users",
    `${deletable.length} users`,
    `批量删除：${deletable.map((user) => user.username).join("、")}`,
  );
  return { success: true, deleted: deletable.map((user) => user.username), skipped };
}

export async function listAdminPointLogs(db, limit = 100) {
  const safeLimit = Math.min(1000, Math.max(1, Number(limit) || 100));
  const logs = rows(
    await db
      .from("point_logs")
      .select("id,user_id,amount,reason,created_at")
      .order("created_at", { ascending: false })
      .limit(safeLimit),
  );
  // 云端 SDK 无 .in()：取回用户表后在 JS 侧建 id→用户名 映射
  const users = rows(await db.from("users").select("id,username").limit(1000));
  const nameById = new Map(users.map((user) => [user.id, user.username]));
  return {
    success: true,
    logs: logs.map((log) => ({
      id: log.id,
      username: nameById.get(log.user_id) || "已注销用户",
      amount: log.amount,
      reason: log.reason,
      created_at: log.created_at,
    })),
  };
}

export { listAdminLogs, recordAdminAction };