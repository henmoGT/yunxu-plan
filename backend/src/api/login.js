
import { createToken } from "../utils/token.js";
import { verifyPassword } from "../utils/password.js";

export async function login(data, env) {
  const username = data?.username?.trim();
  const password = data?.password;

  if (!username || typeof password !== "string" || !password) {
    return {
      success: false,
      message: "账号密码不能为空",
    };
  }

  const user = await env.yunxu_db
    .prepare(
      `SELECT id, username, password_hash, role, points, disabled
       FROM users
       WHERE username = ?`
    )
    .bind(username)
    .first();

  if (!user) {
    return { success: false, message: "账号或密码错误" };
  }

  if (user.disabled) {
    return { success: false, message: "账号已禁用" };
  }

  const valid = await verifyPassword(password, user.password_hash);

  if (!valid) {
    return { success: false, message: "账号或密码错误" };
  }

  await env.yunxu_db
    .prepare("UPDATE users SET last_login = datetime('now') WHERE id = ?")
    .bind(user.id)
    .run();

  // 受控的管理员初始化：账号名命中 ADMIN_USERNAMES（逗号分隔）时升级为管理员。
  // 管理员判定始终以后端数据库中的 role 为准，前端无法自行指定。
  const adminNames = String(env.ADMIN_USERNAMES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (adminNames.includes(username) && user.role !== "admin") {
    await env.yunxu_db
      .prepare("UPDATE users SET role = 'admin' WHERE id = ?")
      .bind(user.id)
      .run();
    user.role = "admin";
  }

  // 创建登录 token 并保存到数据库
  const token = createToken();

  await env.yunxu_db
    .prepare(
      "INSERT INTO sessions (user_id, token) VALUES (?, ?)"
    )
    .bind(user.id, token)
    .run();

  return {
    success: true,
    token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      points: user.points,
    },
  };
}
