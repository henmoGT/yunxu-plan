import { rows, one } from "./db.mjs";

// 平台 SDK 不提供多语句事务：余额用单行 CAS（读-条件写-校验影响行）保证不超扣，
// 流水随后写入；流水失败时按原额补偿回滚。
async function mutatePoints(db, userId, delta, minBalance) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const user = await one(db, "users", "points", [["eq", "id", userId]]);
    if (!user) return { ok: false, missing: true, points: 0 };
    const current = Number(user.points);
    if (minBalance !== undefined && current < minBalance) {
      return { ok: false, points: current };
    }
    const updated = rows(
      await db
        .from("users")
        .update({ points: current + delta })
        .eq("id", userId)
        .eq("points", current)
        .select("points"),
    );
    if (updated.length) return { ok: true, points: Number(updated[0].points) };
  }
  return { ok: false, conflict: true, points: 0 };
}

async function addLog(db, userId, amount, reason) {
  rows(
    await db.from("point_logs").insert({
      user_id: userId,
      amount,
      reason: String(reason || "积分变动").slice(0, 100),
    }),
  );
}

export async function getPoints(db, userId) {
  const user = await one(db, "users", "points", [["eq", "id", userId]]);
  const logs = rows(
    await db
      .from("point_logs")
      .select("amount,reason,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(20),
  );
  return { success: true, points: user ? Number(user.points) : 0, logs };
}

export async function changePoints(db, userId, amount, reason) {
  const amt = Number(amount);
  const allowedRewards = {
    完成任务: 2,
    习惯打卡: 1,
    运动记录: 1,
    英文学习: 1,
    阅读打卡: 1,
  };
  if (!Number.isInteger(amt) || amt <= 0) {
    return {
      success: false,
      message: "普通用户不能直接扣减积分，AI 消耗由服务端自动结算",
      status: 403,
    };
  }
  if (allowedRewards[String(reason || "")] !== amt) {
    return { success: false, message: "积分奖励类型或数量不合法", status: 400 };
  }

  const user = await one(db, "users", "points", [["eq", "id", userId]]);
  if (!user) return { success: false, message: "用户不存在", status: 404 };

  // 北京时间当日已获奖励（管理员发放不计入上限）
  const shifted = new Date(Date.now() + 8 * 3_600_000);
  const dayStart = new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) -
      8 * 3_600_000,
  ).toISOString();
  // 云端 SDK 对 timestamptz 的 gt 过滤不可靠：取最近流水后在 JS 侧按当日窗口过滤
  const recentLogs = rows(
    await db
      .from("point_logs")
      .select("amount,reason,created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(200),
  );
  const earned = recentLogs
    .filter((log) => Number(log.amount) > 0)
    .filter((log) => Date.parse(log.created_at) > Date.parse(dayStart))
    .filter((log) => !String(log.reason || "").startsWith("管理员发放"))
    .reduce((sum, log) => sum + Number(log.amount), 0);
  const remaining = Math.max(0, 10 - earned);
  const finalAmt = Math.min(amt, remaining);
  if (finalAmt <= 0) {
    return {
      success: false,
      message: "今日积分已达上限（10 分）",
      status: 400,
      points: Number(user.points),
    };
  }

  const result = await mutatePoints(db, userId, finalAmt);
  if (!result.ok) {
    return { success: false, message: "积分结算冲突，请稍后重试", status: 409 };
  }
  try {
    await addLog(db, userId, finalAmt, reason);
  } catch (error) {
    await mutatePoints(db, userId, -finalAmt);
    throw error;
  }
  return { success: true, points: result.points, granted: finalAmt };
}

export async function reservePoints(db, userId, amount, reason) {
  const cost = Number(amount);
  if (!Number.isInteger(cost) || cost <= 0 || cost > 1000) {
    return { success: false, message: "AI 积分消耗参数不合法", status: 400 };
  }
  const result = await mutatePoints(db, userId, -cost, cost);
  if (!result.ok) {
    if (result.conflict) {
      return { success: false, message: "积分结算冲突，请稍后重试", status: 409 };
    }
    return { success: false, message: "积分不足", status: 402, points: result.points };
  }
  try {
    await addLog(db, userId, -cost, reason);
  } catch (error) {
    await mutatePoints(db, userId, cost);
    throw error;
  }
  return { success: true, points: result.points, charged: cost };
}

export async function refundPoints(db, userId, amount, reason) {
  const refund = Math.max(0, Number(amount) || 0);
  if (!refund) return;
  const result = await mutatePoints(db, userId, refund);
  if (!result.ok) throw new Error("refund_conflict");
  try {
    await addLog(db, userId, refund, reason);
  } catch (error) {
    await mutatePoints(db, userId, -refund);
    throw error;
  }
}

export { mutatePoints };