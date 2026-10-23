export function adminLogStatement(
  env,
  admin,
  action,
  target = "",
  details = "",
) {
  return env.yunxu_db
    .prepare(
      `INSERT INTO admin_logs
         (admin_user_id, admin_username, action, target, details)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .bind(
      admin.id,
      admin.username,
      String(action || "unknown").slice(0, 40),
      String(target || "").slice(0, 100),
      String(details || "").slice(0, 500),
    );
}

export async function listAdminLogs(env, limit = 50) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const result = await env.yunxu_db
    .prepare(
      `SELECT id, admin_username, action, target, details, created_at
       FROM admin_logs
       ORDER BY id DESC
       LIMIT ?`,
    )
    .bind(safeLimit)
    .all();

  return { success: true, logs: result.results };
}
