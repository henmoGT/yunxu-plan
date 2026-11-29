import { rows, one } from "./db.mjs";
import { createToken } from "./token.mjs";
import { verifyPassword } from "./password.mjs";

export async function login(data, db, env) {
  const username = data?.username?.trim();
  const password = data?.password;

  if (!username || typeof password !== "string" || !password) {
    return { success: false, message: "账号密码不能为空" };
  }

  const user = await one(
    db,
    "users",
    "id,username,password_hash,role,points,disabled,created_at",
    [["eq", "username", username]],
  );
  if (!user) return { success: false, message: "账号或密码错误" };
  if (user.disabled) return { success: false, message: "账号已禁用" };

  const valid = await verifyPassword(password, user.password_hash);
  if (!valid) return { success: false, message: "账号或密码错误" };

  rows(
    await db
      .from("users")
      .update({ last_login: new Date().toISOString() })
      .eq("id", user.id),
  );

  // 受控的管理员初始化：账号名命中 ADMIN_USERNAMES（逗号分隔）时升级为管理员。
  // 管理员判定始终以后端数据库中的 role 为准，前端无法自行指定。
  const adminNames = String(env.ADMIN_USERNAMES || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (adminNames.includes(username) && user.role !== "admin") {
    rows(await db.from("users").update({ role: "admin" }).eq("id", user.id));
    user.role = "admin";
  }

  const token = createToken();
  rows(await db.from("sessions").insert({ user_id: user.id, token }));

  return {
    success: true,
    token,
    user: {
      id: user.id,
      username: user.username,
      role: user.role,
      points: user.points,
      created: String(user.created_at || "").slice(0, 10),
    },
  };
}