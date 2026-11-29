import { rows, one } from "./db.mjs";

const DEFAULT_MODEL = "deepseek-chat";

function normalizeModel(value) {
  const model = String(value || DEFAULT_MODEL).trim();
  return /^[A-Za-z0-9._:-]{1,80}$/.test(model) ? model : null;
}

async function readStoredConfig(db) {
  try {
    return await one(db, "ai_config", "api_key,model,updated_at,updated_by", [
      ["eq", "id", 1],
    ]);
  } catch (error) {
    console.error("读取 AI 配置失败:", error?.code || error);
    return null;
  }
}

export async function getRuntimeAiConfig(db, env) {
  const stored = await readStoredConfig(db);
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

export async function getAdminAiConfig(db, env) {
  const stored = await readStoredConfig(db);
  const runtime = await getRuntimeAiConfig(db, env);
  return {
    success: true,
    configured: Boolean(runtime.apiKey),
    source: runtime.source,
    model: runtime.model,
    updatedAt: stored?.updated_at || null,
    updatedBy: stored?.updated_by || null,
  };
}

export async function updateAiConfig(db, env, admin, body) {
  const current = await readStoredConfig(db);
  const incomingKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
  const clear = body?.clear === true;

  if (incomingKey && !/^sk-[A-Za-z0-9_-]{10,}$/.test(incomingKey)) {
    return { success: false, message: "DeepSeek Key 格式不正确", status: 400 };
  }

  const requestedModel = typeof body?.model === "string" ? body.model.trim() : "";
  const model = requestedModel
    ? normalizeModel(requestedModel)
    : current?.model || DEFAULT_MODEL;
  if (!model) return { success: false, message: "模型名称格式不正确", status: 400 };

  const apiKey = clear ? "" : incomingKey || current?.api_key || "";
  const payload = {
    api_key: apiKey,
    model,
    updated_at: new Date().toISOString(),
    updated_by: admin.username,
  };

  // 单行配置（id 恒为 1），由应用层保证，不依赖 CHECK 约束
  if (current) {
    rows(await db.from("ai_config").update(payload).eq("id", 1));
  } else {
    rows(await db.from("ai_config").insert({ id: 1, ...payload }));
  }

  return getAdminAiConfig(db, env);
}