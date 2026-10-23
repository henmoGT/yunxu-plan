const DEFAULT_MODEL = "deepseek-chat";

function normalizeModel(value) {
  const model = String(value || DEFAULT_MODEL).trim();
  return /^[A-Za-z0-9._:-]{1,80}$/.test(model) ? model : null;
}

async function readStoredConfig(env) {
  try {
    return await env.yunxu_db
      .prepare(
        `SELECT api_key, model, updated_at, updated_by
         FROM ai_config
         WHERE id = 1`,
      )
      .first();
  } catch (error) {
    // Keep environment-based configuration working before the migration runs.
    console.error("读取 AI 配置失败:", error);
    return null;
  }
}

export async function getRuntimeAiConfig(env) {
  const stored = await readStoredConfig(env);
  const apiKey = stored?.api_key || String(env.DEEPSEEK_API_KEY || "").trim();
  return {
    apiKey,
    model: stored?.model || env.DEEPSEEK_MODEL || DEFAULT_MODEL,
    source: stored?.api_key
      ? "database"
      : env.DEEPSEEK_API_KEY
        ? "environment"
        : "none",
  };
}

export async function getAdminAiConfig(env) {
  const stored = await readStoredConfig(env);
  const runtime = await getRuntimeAiConfig(env);
  return {
    success: true,
    configured: Boolean(runtime.apiKey),
    source: runtime.source,
    model: runtime.model,
    updatedAt: stored?.updated_at || null,
    updatedBy: stored?.updated_by || null,
  };
}

export async function updateAiConfig(env, admin, body) {
  const current = await readStoredConfig(env);
  const incomingKey =
    typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const clear = body?.clear === true;

  if (incomingKey && !/^sk-[A-Za-z0-9_-]{10,}$/.test(incomingKey)) {
    return { success: false, message: "DeepSeek Key 格式不正确", status: 400 };
  }

  const requestedModel =
    typeof body?.model === "string" ? body.model.trim() : "";
  const model = requestedModel
    ? normalizeModel(requestedModel)
    : current?.model || DEFAULT_MODEL;
  if (!model) {
    return { success: false, message: "模型名称格式不正确", status: 400 };
  }

  const apiKey = clear ? "" : incomingKey || current?.api_key || "";

  await env.yunxu_db
    .prepare(
      `INSERT INTO ai_config (id, api_key, model, updated_at, updated_by)
       VALUES (1, ?, ?, datetime('now'), ?)
       ON CONFLICT(id) DO UPDATE SET
         api_key = excluded.api_key,
         model = excluded.model,
         updated_at = datetime('now'),
         updated_by = excluded.updated_by`,
    )
    .bind(apiKey, model, admin.username)
    .run();

  return getAdminAiConfig(env);
}
