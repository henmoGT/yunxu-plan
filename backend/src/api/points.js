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
