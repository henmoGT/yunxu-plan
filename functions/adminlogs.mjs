import { rows } from "./db.mjs";

export async function recordAdminAction(db, admin, action, target = "", details = "") {
  try {
    rows(
      await db.from("admin_logs").insert({
        admin_user_id: admin.id,
        admin_username: admin.username,
        action: String(action || "unknown").slice(0, 40),
        target: String(target || "").slice(0, 100),
        details: String(details || "").slice(0, 500),
      }),
    );
  } catch (error) {
    // 日志失败不回滚已完成的管理操作
    console.error("写入管理员日志失败:", error?.code || error);
  }
}

export async function listAdminLogs(db, limit = 50) {
  const safeLimit = Math.min(100, Math.max(1, Number(limit) || 50));
  const logs = rows(
    await db
      .from("admin_logs")
      .select("id,admin_username,action,target,details,created_at")
      .order("created_at", { ascending: false })
      .limit(safeLimit),
  );
  return { success: true, logs };
}