const MAX_ITEMS = 2000;
const MAX_SIZE = 500_000;

function parseField(text, fallback) {
  if (typeof text !== "string" || !text) return fallback;
  try {
    const value = JSON.parse(text);
    return value == null ? fallback : value;
  } catch {
    throw new Error("云端数据格式损坏");
  }
}

export async function getWorkspace(env, userId) {
  const row = await env.yunxu_db
    .prepare(
      `SELECT rev, tasks_json, goals_json, review_json, data_json, updated_at
       FROM workspaces
       WHERE user_id = ?`,
    )
    .bind(userId)
    .first();

  if (!row) {
    return { success: true, rev: 0, tasks: [], goals: [], review: {}, data: {}, updated_at: null };
  }

  return {
    success: true,
    rev: row.rev,
    tasks: parseField(row.tasks_json, []),
    goals: parseField(row.goals_json, []),
    review: parseField(row.review_json, {}),
    data: parseField(row.data_json, {}),
    updated_at: row.updated_at,
  };
}

export async function putWorkspace(env, userId, baseRev, tasks, goals, review, data) {
  const rev = Number(baseRev);
  if (!Number.isInteger(rev) || rev < 0) {
    return { success: false, message: "baseRev 不合法", status: 400 };
  }
  if (!Array.isArray(tasks) || !Array.isArray(goals)) {
    return { success: false, message: "tasks/goals 必须是数组", status: 400 };
  }
  if (review === null || typeof review !== "object" || Array.isArray(review)) {
    return { success: false, message: "review 必须是对象", status: 400 };
  }
  if (tasks.length > MAX_ITEMS || goals.length > MAX_ITEMS) {
    return { success: false, message: "数据条数过多", status: 413 };
  }

  const tasksJson = JSON.stringify(tasks);
  const goalsJson = JSON.stringify(goals);
  const reviewJson = JSON.stringify(review);
  const dataJson =
    data && typeof data === "object" && !Array.isArray(data) ? JSON.stringify(data) : "{}";
  if (tasksJson.length + goalsJson.length + reviewJson.length + dataJson.length > MAX_SIZE) {
    return { success: false, message: "数据体积过大", status: 413 };
  }

  // 原子条件更新：只有 rev 匹配才写入，避免并发请求都通过旧版本检查
  const updated = await env.yunxu_db
    .prepare(
      `UPDATE workspaces
       SET rev = rev + 1,
           tasks_json = ?,
           goals_json = ?,
           review_json = ?,
           data_json = ?,
           updated_at = datetime('now')
       WHERE user_id = ? AND rev = ?`,
    )
    .bind(tasksJson, goalsJson, reviewJson, dataJson, userId, rev)
    .run();

  if (updated.meta.changes > 0) {
    return { success: true, rev: rev + 1 };
  }

  const current = await env.yunxu_db
    .prepare("SELECT rev FROM workspaces WHERE user_id = ?")
    .bind(userId)
    .first();

  // 首次写入：没有记录且 baseRev=0 时插入；并发插入由 UNIQUE 约束兜底
  if (!current && rev === 0) {
    try {
      await env.yunxu_db
        .prepare(
          `INSERT INTO workspaces (user_id, rev, tasks_json, goals_json, review_json, data_json)
           VALUES (?, 1, ?, ?, ?, ?)`,
        )
        .bind(userId, tasksJson, goalsJson, reviewJson, dataJson)
        .run();
      return { success: true, rev: 1 };
    } catch {
      // 并发插入失败，按冲突处理
    }
  }

  const latest = current || (await env.yunxu_db
    .prepare("SELECT rev FROM workspaces WHERE user_id = ?")
    .bind(userId)
    .first());

  return {
    success: false,
    code: "version_conflict",
    message: "云端数据已更新，请重新加载",
    rev: latest ? latest.rev : 0,
    status: 409,
  };
}
