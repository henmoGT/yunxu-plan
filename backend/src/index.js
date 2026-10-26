import { register } from "./api/register.js";
import { login } from "./api/login.js";
import {
  deleteUser,
  deleteUsers,
  grantPoints,
  listAdminLogs,
  listAdminPointLogs,
  listUsers,
  recordAdminAction,
  setUserDisabled,
} from "./api/admin-audit.js";
import { getWorkspace, putWorkspace } from "./api/workspace.js";
import {
  changePoints,
  getPoints,
  refundPoints,
  reservePoints,
} from "./api/points.js";
import { analyzeData, adjustPlan, chatAssistant } from "./api/ai.js";
import { getAdminAiConfig, updateAiConfig } from "./api/ai-config.js";
import { consumeRateLimit } from "./utils/rate-limit.js";

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}

function json(data, init = {}) {
  return Response.json(data, {
    ...init,
    headers: { ...corsHeaders(), ...(init.headers || {}) },
  });
}

function sessionCookie(request, token, maxAge = 7 * 24 * 60 * 60) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `yunxu_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

function authJson(request, data, init = {}) {
  return json(data, {
    ...init,
    headers: {
      ...(init.headers || {}),
      ...(data?.token
        ? { "Set-Cookie": sessionCookie(request, data.token) }
        : {}),
    },
  });
}

function getToken(request) {
  const authorization = request.headers.get("Authorization") || "";
  const bearer = authorization.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (bearer) return bearer[1];
  const cookie = request.headers.get("Cookie") || "";
  return (
    cookie.match(/(?:^|;\s*)yunxu_session=([a-f0-9]{64})(?:;|$)/i)?.[1] ||
    null
  );
}

async function getAuthUser(request, env) {
  const token = getToken(request);
  if (!token) return null;
  const result = await env.yunxu_db
    .prepare(
      `SELECT users.id, users.username, users.role, users.points, users.disabled
       FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token = ?
         AND sessions.created_at > datetime('now', '-7 days')`,
    )
    .bind(token)
    .first();
  if (!result || result.disabled) return null;
  return {
    id: result.id,
    username: result.username,
    role: result.role,
    points: result.points,
  };
}

function aiFailure(error) {
  const message = error instanceof Error ? error.message : "AI 请求失败";
  const status = message.includes("AI 服务未配置") ? 503 : 502;
  console.error("AI 请求失败:", error);
  return json({ success: false, message }, { status });
}

function clientKey(request) {
  return request.headers.get("CF-Connecting-IP") || "local";
}

async function runChargedAi(request, env, { cost, reason, operation }) {
  const user = await getAuthUser(request, env);
  if (!user) {
    return json({ success: false, message: "未登录或登录已失效" }, { status: 401 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ success: false, message: "请求数据格式不正确" }, { status: 400 });
  }

  const limits = [
    [`ai-minute:${user.id}`, 6, 60_000],
    [`ai-day:${user.id}`, 30, 86_400_000],
    ["ai-global-minute", 20, 60_000],
    ["ai-global-day", 500, 86_400_000],
  ];
  for (const [key, limit, windowMs] of limits) {
    const result = await consumeRateLimit(env, key, limit, windowMs);
    if (!result.allowed) {
      return json(
        {
          success: false,
          message: "AI 请求过于频繁，请稍后重试",
          retryAfter: result.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { "Retry-After": String(result.retryAfterSeconds) },
        },
      );
    }
  }

  const charge = await reservePoints(env, user.id, cost, reason);
  if (!charge.success) {
    return json(
      { success: false, message: charge.message, points: charge.points },
      { status: charge.status || 402 },
    );
  }

  try {
    const result = await operation(body);
    return json({ success: true, ...result, points: charge.points });
  } catch (error) {
    try {
      await refundPoints(env, user.id, cost, `${reason}失败退回`);
    } catch (refundError) {
      console.error("AI 失败退款异常:", refundError);
    }
    return aiFailure(error);
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    if (url.pathname === "/api/status") {
      return json({ name: "云序计划", status: "running", version: "0.1.0" });
    }

    if (url.pathname === "/api/register" && request.method === "POST") {
      try {
        const body = await request.json();
        const globalRate = await consumeRateLimit(
          env,
          "register-global",
          60,
          60 * 60_000,
        );
        if (!globalRate.allowed) {
          return json(
            {
              success: false,
              message: "当前注册人数较多，请稍后再试",
              retryAfter: globalRate.retryAfterSeconds,
            },
            {
              status: 429,
              headers: { "Retry-After": String(globalRate.retryAfterSeconds) },
            },
          );
        }
        const rate = await consumeRateLimit(
          env,
          `register:${clientKey(request)}`,
          8,
          10 * 60_000,
        );
        if (!rate.allowed) {
          return json(
            {
              success: false,
              message: "注册请求过于频繁，请稍后再试",
              retryAfter: rate.retryAfterSeconds,
            },
            {
              status: 429,
              headers: { "Retry-After": String(rate.retryAfterSeconds) },
            },
          );
        }
        const result = await register(body, env);
        return authJson(request, result, { status: result.success ? 201 : 400 });
      } catch (error) {
        console.error("注册失败：", error);
        return json({ success: false, message: "服务器暂时出错，请稍后重试" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/login" && request.method === "POST") {
      try {
        const body = await request.json();
        const result = await login(body, env);
        return authJson(request, result, { status: result.success ? 200 : 400 });
      } catch (error) {
        console.error("登录失败：", error);
        return json({ success: false, message: "服务器暂时出错，请稍后重试" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/me" && request.method === "GET") {
      try {
        const user = await getAuthUser(request, env);
        if (!user) {
          return json({ success: false, message: "未登录或登录已失效" }, { status: 401 });
        }
        return json({ success: true, user });
      } catch (error) {
        console.error("获取用户信息失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/logout" && request.method === "POST") {
      try {
        const token = getToken(request);
        if (token) {
          await env.yunxu_db.prepare("DELETE FROM sessions WHERE token = ?").bind(token).run();
        }
        return json(
          { success: true },
          {
            headers: {
              "Set-Cookie": sessionCookie(request, "", 0),
            },
          },
        );
      } catch (error) {
        console.error("退出登录失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/points" && request.method === "GET") {
      try {
        const user = await getAuthUser(request, env);
        if (!user) {
          return json({ success: false, message: "未登录或登录已失效" }, { status: 401 });
        }
        return json(await getPoints(env, user.id));
      } catch (error) {
        console.error("查询积分失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/points/change" && request.method === "POST") {
      const user = await getAuthUser(request, env);
      if (!user) {
        return json({ success: false, message: "未登录或登录已失效" }, { status: 401 });
      }
      try {
        const body = await request.json();
        const result = await changePoints(env, user.id, body?.amount, body?.reason);
        return json(result, { status: result.status || 200 });
      } catch (error) {
        console.error("积分变动失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/ai/analyze" && request.method === "POST") {
      return runChargedAi(request, env, {
        cost: 2,
        reason: "AI 数据解读",
        operation: (body) => analyzeData(env, body?.payload),
      });
    }

    if (url.pathname === "/api/workspace" && request.method === "GET") {
      const user = await getAuthUser(request, env);
      if (!user) {
        return json({ success: false, message: "未登录或登录已失效" }, { status: 401 });
      }
      try {
        return json(await getWorkspace(env, user.id));
      } catch (error) {
        console.error("读取工作区失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/workspace" && request.method === "PUT") {
      const user = await getAuthUser(request, env);
      if (!user) {
        return json({ success: false, message: "未登录或登录已失效" }, { status: 401 });
      }
      try {
        const body = await request.json();
        const result = await putWorkspace(
          env,
          user.id,
          body?.baseRev,
          body?.tasks,
          body?.goals,
          body?.review,
          body?.data,
        );
        return json(result, { status: result.status || 200 });
      } catch (error) {
        console.error("保存工作区失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/ai/adjust" && request.method === "POST") {
      return runChargedAi(request, env, {
        cost: 2,
        reason: "AI 计划调整",
        operation: (body) => adjustPlan(env, body?.input),
      });
    }

    if (url.pathname === "/api/ai/chat" && request.method === "POST") {
      return runChargedAi(request, env, {
        cost: 1,
        reason: "AI 对话",
        operation: (body) =>
          chatAssistant(env, body?.message, body?.context || {}),
      });
    }

    if (
      url.pathname === "/api/admin/users" &&
      ["GET", "DELETE"].includes(request.method)
    ) {
      try {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") {
          return json({ success: false, message: "需要管理员身份" }, { status: 403 });
        }
        if (request.method === "GET") {
          return json(await listUsers(env));
        }
        const body = await request.json();
        const result = await deleteUsers(env, admin, body?.usernames);
        return json(result, { status: result.status || 200 });
      } catch (error) {
        console.error("管理用户列表失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/admin/grant" && request.method === "POST") {
      try {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") {
          return json({ success: false, message: "需要管理员身份" }, { status: 403 });
        }
        const body = await request.json();
        const result = await grantPoints(env, admin, body?.username, body?.amount, body?.reason);
        return json(result, { status: result.status || 200 });
      } catch (error) {
        console.error("发放积分失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (
      url.pathname === "/api/admin/ai-config" &&
      ["GET", "PUT"].includes(request.method)
    ) {
      try {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") {
          return json({ success: false, message: "需要管理员身份" }, { status: 403 });
        }
        if (request.method === "GET") {
          return json(await getAdminAiConfig(env));
        }
        const body = await request.json();
        const result = await updateAiConfig(env, admin, body);
        if (result.success) {
          await recordAdminAction(
            env,
            admin,
            "ai_config_update",
            "deepseek",
            `${body?.clear === true ? "清除" : "更新"} AI 配置；model=${result.model || "unknown"}`,
          );
        }
        return json(result, { status: result.status || 200 });
      } catch (error) {
        console.error("更新 AI 配置失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (url.pathname === "/api/admin/logs" && request.method === "GET") {
      try {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") {
          return json({ success: false, message: "需要管理员身份" }, { status: 403 });
        }
        return json(await listAdminLogs(env, new URL(request.url).searchParams.get("limit")));
      } catch (error) {
        console.error("读取管理员日志失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    if (
      url.pathname === "/api/admin/point-logs" &&
      request.method === "GET"
    ) {
      try {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") {
          return json({ success: false, message: "需要管理员身份" }, { status: 403 });
        }
        return json(
          await listAdminPointLogs(
            env,
            new URL(request.url).searchParams.get("limit"),
          ),
        );
      } catch (error) {
        console.error("读取管理员积分流水失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    const adminUserMatch = url.pathname.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (adminUserMatch) {
      try {
        const admin = await getAuthUser(request, env);
        if (!admin || admin.role !== "admin") {
          return json({ success: false, message: "需要管理员身份" }, { status: 403 });
        }
        const username = decodeURIComponent(adminUserMatch[1]);
        if (request.method === "POST") {
          const body = await request.json();
          const result = await setUserDisabled(
            env,
            admin,
            username,
            Boolean(body?.disabled),
          );
          return json(result, { status: result.status || 200 });
        }
        if (request.method === "DELETE") {
          const result = await deleteUser(env, admin, username);
          return json(result, { status: result.status || 200 });
        }
        return json({ success: false, message: "不支持的请求方法" }, { status: 405 });
      } catch (error) {
        console.error("管理用户失败", error);
        return json({ success: false, message: "服务器暂时出错" }, { status: 500 });
      }
    }

    return json({ message: "Yunxu API", path: url.pathname }, { status: 404 });
  },
};
