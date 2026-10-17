export async function listUsers(env) {
  const users = await env.yunxu_db
    .prepare(
      `SELECT id, username, role, points, disabled, created_at, last_login
       FROM users
       ORDER BY id ASC`,
    )
    .all();

  return { success: true, users: users.results };
}

export async function grantPoints(env, admin, targetUsername, amount, reason) {
  const username = String(targetUsername || "").trim();
  if (!username) {
    return { success: false, message: "请指定要发放的用户", status: 400 };
  }

  const amountNum = Number(amount);
  if (!Number.isInteger(amountNum) || amountNum < 1 || amountNum > 100000) {
    return { success: false, message: "发放数量须为 1-100000 的整数", status: 400 };
  }

  const target = await env.yunxu_db
    .prepare("SELECT id, username FROM users WHERE username = ?")
    .bind(username)
    .first();

  if (!target) {
    return { success: false, message: "用户不存在", status: 404 };
  }

  const note = String(reason || "管理员发放").trim().slice(0, 100);
  const logReason = `${note}（操作人：${admin.username}）`;

  // 余额更新与发放记录在同一次 D1 batch 中写入，保持一致
  await env.yunxu_db.batch([
    env.yunxu_db
      .prepare("UPDATE users SET points = points + ? WHERE id = ?")
      .bind(amountNum, target.id),
    env.yunxu_db
      .prepare("INSERT INTO point_logs (user_id, amount, reason) VALUES (?, ?, ?)")
      .bind(target.id, amountNum, logReason),
  ]);

  const updated = await env.yunxu_db
    .prepare("SELECT points FROM users WHERE id = ?")
    .bind(target.id)
    .first();

  return {
    success: true,
    username: target.username,
    points: updated.points,
    granted: amountNum,
  };
}

export async function setUserDisabled(env, username, disabled) {
  const name = String(username || "").trim();
  const target = await env.yunxu_db
    .prepare("SELECT id, role FROM users WHERE username = ?")
    .bind(name)
    .first();

  if (!target) {
    return { success: false, message: "用户不存在", status: 404 };
  }
  if (target.role === "admin") {
    return { success: false, message: "不能禁用管理员账号", status: 400 };
  }

  await env.yunxu_db
    .prepare("UPDATE users SET disabled = ? WHERE id = ?")
    .bind(disabled ? 1 : 0, target.id)
    .run();

  return { success: true, username: name, disabled: Boolean(disabled) };
}

export async function deleteUser(env, username) {
  const name = String(username || "").trim();
  const target = await env.yunxu_db
    .prepare("SELECT id, role FROM users WHERE username = ?")
    .bind(name)
    .first();

  if (!target) {
    return { success: false, message: "用户不存在", status: 404 };
  }
  if (target.role === "admin") {
    return { success: false, message: "不能删除管理员账号", status: 400 };
  }

  await env.yunxu_db.batch([
    env.yunxu_db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(target.id),
    env.yunxu_db.prepare("DELETE FROM point_logs WHERE user_id = ?").bind(target.id),
    env.yunxu_db.prepare("DELETE FROM users WHERE id = ?").bind(target.id),
  ]);

  return { success: true, username: name };
}
