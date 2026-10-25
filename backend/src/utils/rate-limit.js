export async function consumeRateLimit(env, key, limit, windowMs) {
  const now = Date.now();
  const windowStart = now - (now % windowMs);
  try {
    await env.yunxu_db
      .prepare(
        `INSERT INTO rate_limits (key, window_start, count)
         VALUES (?, ?, 1)
         ON CONFLICT(key) DO UPDATE SET
           count = CASE
             WHEN rate_limits.window_start < ? THEN 1
             ELSE rate_limits.count + 1
           END,
           window_start = CASE
             WHEN rate_limits.window_start < ? THEN ?
             ELSE rate_limits.window_start
           END`,
      )
      .bind(key, windowStart, windowStart, windowStart, windowStart)
      .run();
    const row = await env.yunxu_db
      .prepare("SELECT count, window_start FROM rate_limits WHERE key = ?")
      .bind(key)
      .first();
    const count = Number(row?.count || 1);
    return {
      allowed: count <= limit,
      count,
      limit,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((Number(row?.window_start || windowStart) + windowMs - now) / 1000),
      ),
    };
  } catch (error) {
    console.error("限流表不可用，暂时跳过限流:", error);
    return { allowed: true, count: 0, limit, retryAfterSeconds: 0, disabled: true };
  }
}
