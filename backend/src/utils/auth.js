export function getToken(request) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+([a-f0-9]{64})$/i);
  return match ? match[1] : null;
}

export async function getAuthUser(request, env) {
  const token = getToken(request);
  if (!token) {
    return null;
  }

  const result = await env.yunxu_db
    .prepare(`
      SELECT
        users.id,
        users.username,
        users.role,
        users.points,
        users.disabled
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token = ?
        AND sessions.created_at > datetime('now', '-7 days')
    `)
    .bind(token)
    .first();

  if (!result || result.disabled) {
    return null;
  }

  return {
    id: result.id,
    username: result.username,
    role: result.role,
    points: result.points,
  };
}
