import { rows, one } from "./db.mjs";
import { hashPassword } from "./password.mjs";
import { createToken } from "./token.mjs";

export async function register(data, db) {
  const username = data?.username?.trim();
  const password = data?.password;

  if (!username || typeof password !== "string" || !password) {
    return { success: false, message: "账号密码不能为空" };
  }
  if (!/^[A-Za-z0-9_一-龥]{2,16}$/.test(username)) {
    return { success: false, message: "账号需为 2-16 位字母、数字、汉字或下划线" };
  }
  if (password.length < 6 || password.length > 128) {
    return { success: false, message: "密码长度需为 6-128 位" };
  }

  const exists = await one(db, "users", "id", [["eq", "username", username]]);
  if (exists) return { success: false, message: "用户已存在" };

  const passwordHash = await hashPassword(password);
  const inserted = rows(
    await db
      .from("users")
      .insert({ username, password_hash: passwordHash, points: 100 })
      .select("id,created_at"),
  );
  const userId = inserted[0].id;

  const token = createToken();
  rows(await db.from("sessions").insert({ user_id: userId, token }));

  return {
    success: true,
    token,
    user: {
      id: userId,
      username,
      role: "user",
      points: 100,
      created: String(inserted[0].created_at || "").slice(0, 10),
    },
  };
}