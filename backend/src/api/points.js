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

  await env.yunxu_db.batch([
    env.yunxu_db
      .prepare("UPDATE users SET points = points + ? WHERE id = ?")
      .bind(amt, userId),
    env.yunxu_db
      .prepare("INSERT INTO point_logs (user_id, amount, reason) VALUES (?, ?, ?)")
      .bind(userId, amt, String(reason || "积分变动").slice(0, 100)),
  ]);

  const updated = await env.yunxu_db
    .prepare("SELECT points FROM users WHERE id = ?")
    .bind(userId)
    .first();

  return { success: true, points: updated.points };
}
