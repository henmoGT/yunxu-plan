import { rows, one } from "./db.mjs";

export function getToken(request) {
  const authorization = request.headers.get("Authorization") || "";
  const bearer = authorization.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (bearer) return bearer[1];
  const cookie = request.headers.get("Cookie") || "";
  return (
    cookie.match(/(?:^|;\s*)yunxu_session=([a-f0-9]{64})(?:;|$)/i)?.[1] || null
  );
}

export async function getAuthUser(request, db) {
  const token = getToken(request);
  if (!token) return null;

  // 云端 SDK 对 timestamptz 的 gt 过滤不可靠：只按令牌等值查询，时间在 JS 侧比较
  const session = await one(db, "sessions", "user_id,created_at", [
    ["eq", "token", token],
  ]);
  if (!session) return null;
  const createdAt = Date.parse(session.created_at);
  if (!Number.isFinite(createdAt) || createdAt <= Date.now() - 7 * 86_400_000) {
    return null;
  }

  const user = await one(db, "users", "id,username,role,points,disabled,created_at", [
    ["eq", "id", session.user_id],
  ]);
  if (!user || user.disabled) return null;

  return {
    id: user.id,
    username: user.username,
    role: user.role,
    points: user.points,
    created: String(user.created_at || "").slice(0, 10),
  };
}