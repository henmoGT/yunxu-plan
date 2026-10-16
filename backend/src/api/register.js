
import { hashPassword } from "../utils/password.js";
import { createToken } from "../utils/token.js";

export async function register(data, env) {
  const username = data?.username?.trim();
  const password = data?.password;

  if (!username || typeof password !== "string" || !password) {
    return { success: false, message: "账号密码不能为空" };
  }

  if (!/^[A-Za-z0-9_\u4e00-\u9fa5]{2,16}$/.test(username)) {
    return {
      success: false,
      message: "账号需为 2-16 位字母、数字、汉字或下划线",
    };
  }

  if (password.length < 6 || password.length > 128) {
    return {
      success: false,
      message: "密码长度需为 6-128 位",
    };
  }

  const exists = await env.yunxu_db
    .prepare("SELECT id FROM users WHERE username = ?")
    .bind(username)
    .first();

  if (exists) {
    return { success: false, message: "用户已存在" };
  }

  const passwordHash = await hashPassword(password);

  const result = await env.yunxu_db
    .prepare(
      "INSERT INTO users (username, password_hash, points) VALUES (?, ?, ?)"
    )
    .bind(username, passwordHash, 100)
    .run();

  // 注册成功后直接创建登录会话，返回 token
  const token = createToken();
  await env.yunxu_db
    .prepare("INSERT INTO sessions (user_id, token) VALUES (?, ?)")
    .bind(result.meta.last_row_id, token)
    .run();

  return {
    success: true,
    token,
    user: {
      id: result.meta.last_row_id,
      username,
      role: "user",
      points: 100,
    },
  };
}
