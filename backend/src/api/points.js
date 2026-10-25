export async function getPoints(env, userId) {
  const user = await env.yunxu_db
    .prepare("SELECT points FROM users WHERE id = ?")
    .bind(userId)
    .first();

  const logs = await env.yunxu_db
    .prepare(
      `SELECT amount, reason, created_at
       FROM point_logs
       WHERE user_id = ?
       ORDER BY id DESC
       LIMIT 20`,
    )
    .bind(userId)
    .all();

  return {
    success: true,
    points: user ? user.points : 0,
    logs: logs.results,
  };
}

export async function changePoints(env, userId, amount, reason) {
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
    return {
      success: false,
      message: "积分奖励类型或数量不合法",
      status: 400,
    };
  }

  const user = await env.yunxu_db
    .prepare("SELECT points FROM users WHERE id = ?")
    .bind(userId)
    .first();

  if (!user) {
    return { success: false, message: "用户不存在", status: 404 };
  }

  const today = await env.yunxu_db
    .prepare(
      `SELECT COALESCE(SUM(amount), 0) AS earned
       FROM point_logs
       WHERE user_id = ?
         AND amount > 0
         AND reason NOT LIKE '管理员发放%'
         AND date(created_at, '+8 hours') = date('now', '+8 hours')`,
    )
    .bind(userId)
    .first();
  const earned = Number(today?.earned || 0);
  const remaining = Math.max(0, 10 - earned);
  const finalAmt = Math.min(amt, remaining);
  if (finalAmt <= 0) {
    return {
      success: false,
      message: "今日积分已达上限（10 分）",
      status: 400,
      points: user.points,
    };
  }

  await env.yunxu_db.batch([
    env.yunxu_db
      .prepare("UPDATE users SET points = points + ? WHERE id = ?")
      .bind(finalAmt, userId),
    env.yunxu_db
      .prepare("INSERT INTO point_logs (user_id, amount, reason) VALUES (?, ?, ?)")
      .bind(userId, finalAmt, String(reason || "积分变动").slice(0, 100)),
  ]);

  const updated = await env.yunxu_db
    .prepare("SELECT points FROM users WHERE id = ?")
    .bind(userId)
    .first();

  return { success: true, points: updated.points, granted: finalAmt };
}

export async function reservePoints(env, userId, amount, reason) {
  const cost = Number(amount);
  if (!Number.isInteger(cost) || cost <= 0 || cost > 1000) {
    return { success: false, message: "AI 积分消耗参数不合法", status: 400 };
  }
  const updated = await env.yunxu_db
    .prepare("UPDATE users SET points = points - ? WHERE id = ? AND points >= ?")
    .bind(cost, userId, cost)
    .run();
  if (Number(updated.meta?.changes || 0) === 0) {
    const current = await env.yunxu_db
      .prepare("SELECT points FROM users WHERE id = ?")
      .bind(userId)
      .first();
    return {
      success: false,
      message: "积分不足",
      status: 402,
      points: Number(current?.points || 0),
    };
  }
  try {
    await env.yunxu_db
      .prepare(
        "INSERT INTO point_logs (user_id, amount, reason) VALUES (?, ?, ?)",
      )
      .bind(userId, -cost, reason)
      .run();
  } catch (error) {
    await env.yunxu_db
      .prepare("UPDATE users SET points = points + ? WHERE id = ?")
      .bind(cost, userId)
      .run();
    throw error;
  }
  const current = await env.yunxu_db
    .prepare("SELECT points FROM users WHERE id = ?")
    .bind(userId)
    .first();
  return { success: true, points: Number(current?.points || 0), charged: cost };
}

export async function refundPoints(env, userId, amount, reason) {
  const refund = Math.max(0, Number(amount) || 0);
  if (!refund) return;
  await env.yunxu_db.batch([
    env.yunxu_db
      .prepare("UPDATE users SET points = points + ? WHERE id = ?")
      .bind(refund, userId),
    env.yunxu_db
      .prepare(
        "INSERT INTO point_logs (user_id, amount, reason) VALUES (?, ?, ?)",
      )
      .bind(userId, refund, reason),
  ]);
}
