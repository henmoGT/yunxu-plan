export function rows(result) {
  if (result?.error) {
    const err = new Error(result.error.code || "database_error");
    err.code = result.error.code;
    err.status = result.error.status;
    throw err;
  }
  return result?.data || [];
}

export async function one(db, table, select, filters) {
  let query = db.from(table).select(select);
  for (const [op, column, value] of filters) {
    query = query[op](column, value);
  }
  const found = rows(await query.limit(1));
  return found[0] || null;
}