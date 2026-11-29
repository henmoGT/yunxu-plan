import { rows } from "./db.mjs";

export async function consumeRateLimit(db, key, limit, windowMs) {
  const now = Date.now();
  const windowStart = now - (now % windowMs);
  try {
    const found = rows(
      await db.from("rate_limits").select("window_start,count").eq("key", key).limit(1),
    );
    if (!found.length) {
      await db
        .from("rate_limits")
        .insertIfAbsent({ key, window_start: windowStart, count: 1 }, { onConflict: "key" });
    } else {
      const row = found[0];
      if (Number(row.window_start) < windowStart) {
        await db
          .from("rate_limits")
          .update({ window_start: windowStart, count: 1 })
          .eq("key", key)
          .eq("window_start", row.window_start);
      } else {
        await db
          .from("rate_limits")
          .update({ count: Number(row.count) + 1 })
          .eq("key", key)
          .eq("window_start", row.window_start)
          .eq("count", row.count);
      }
    }
    const after = rows(
      await db.from("rate_limits").select("count,window_start").eq("key", key).limit(1),
    );
    const count = Number(after[0]?.count || 1);
    return {
      allowed: count <= limit,
      count,
      limit,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((Number(after[0]?.window_start || windowStart) + windowMs - now) / 1000),
      ),
    };
  } catch (error) {
    console.error("限流表不可用，暂时跳过限流:", error?.code || error);
    return { allowed: true, count: 0, limit, retryAfterSeconds: 0, disabled: true };
  }
}