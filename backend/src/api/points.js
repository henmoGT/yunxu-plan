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
  if (!Number.isInteger(amt) || amt === 0 || amt < -100000 || amt > 100000) {
    return { success: false, message: "积分变动须为 -100000 到 100000 的非零整数", status: 400 };
  }

  const user = await env.yunxu_db
    .prepare("SELECT points FROM users WHERE id = ?")
    .bind(userId)
    .first();

  if (!user) {
    return { success: false, message: "用户不存在", status: 404 };
  }

  if (amt < 0 && user.points < -amt) {
    return { success: false, message: "积分不足", status: 400 };
  }

  let finalAmt = amt;
  if (amt > 0) {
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
    finalAmt = Math.min(amt, remaining);
    if (finalAmt <= 0) {
      return {
        success: false,
        message: "今日积分已达上限（10 分）",
        status: 400,
        points: user.points,
      };
    }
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
