// 本地测试用的无凭据内存数据库，实现与平台 SDK 相同的调用面。
// 仅用于 dev/ 本地验证，不进入 functions/ 发布包。
const DEFAULTS = {
  users: { role: "user", points: 0, disabled: false },
  sessions: {},
  point_logs: { reason: "管理员发放" },
  workspaces: { rev: 0, tasks_json: "[]", goals_json: "[]", review_json: "{}", data_json: "{}" },
  ai_config: { api_key: "", model: "deepseek-chat", updated_by: null },
  admin_logs: { target: "", details: "" },
  rate_limits: { count: 0 },
};
const UNIQUE = {
  users: ["username"],
  sessions: ["token"],
  workspaces: ["user_id"],
  ai_config: ["id"],
  rate_limits: ["key"],
};

function matches(row, filters) {
  return filters.every(([op, column, value]) => {
    const cell = row[column];
    if (op === "eq") return cell === value;
    if (op === "gt") return cell > value;
    if (op === "in") return value.includes(cell);
    throw new Error(`fake-db: unsupported filter ${op}`);
  });
}

class Query {
  constructor(table, store, mode, payload) {
    this.table = table;
    this.store = store;
    this.mode = mode;
    this.payload = payload;
    this.filters = [];
    this.columns = null;
    this.ordering = null;
    this.cap = Infinity;
    this.returning = false;
    this.conflict = null;
  }
  select(columns) { this.columns = columns; this.returning = true; return this; }
  eq(c, v) { this.filters.push(["eq", c, v]); return this; }
  gt(c, v) { this.filters.push(["gt", c, v]); return this; }
  in(c, v) { this.filters.push(["in", c, v]); return this; }
  order(c, opts = {}) { this.ordering = [c, opts.ascending !== false]; return this; }
  limit(n) { this.cap = n; return this; }

  project(row) {
    if (!this.columns || this.columns === "*") return { ...row };
    const out = {};
    for (const col of this.columns.split(",")) out[col.trim()] = row[col.trim()];
    return out;
  }

  async run() {
    const rows = this.store.get(this.table) || [];
    if (this.mode === "select") {
      let found = rows.filter((r) => matches(r, this.filters));
      if (this.ordering) {
        const [col, asc] = this.ordering;
        found = [...found].sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (asc ? 1 : -1));
      }
      return { data: found.slice(0, this.cap).map((r) => this.project(r)), error: null };
    }
    if (this.mode === "insert" || this.mode === "insertIfAbsent") {
      const now = new Date().toISOString();
      const record = { id: crypto.randomUUID(), created_at: now, ...DEFAULTS[this.table], ...this.payload };
      if (this.table === "workspaces") record.updated_at = now;
      if (this.table === "ai_config") record.updated_at = now;
      const uniques = UNIQUE[this.table] || [];
      const clash = uniques.length > 0 && rows.some((r) => uniques.every((c) => r[c] === record[c]));
      if (clash) {
        if (this.mode === "insertIfAbsent") return { data: [], error: null };
        return { data: null, error: { code: "23505", status: 409 } };
      }
      rows.push(record);
      this.store.set(this.table, rows);
      return { data: this.returning ? [this.project(record)] : [record], error: null };
    }
    if (this.mode === "update") {
      const affected = rows.filter((r) => matches(r, this.filters));
      for (const row of affected) Object.assign(row, this.payload);
      return { data: this.returning ? affected.map((r) => this.project(r)) : null, error: null };
    }
    if (this.mode === "delete") {
      const keep = rows.filter((r) => !matches(r, this.filters));
      const removed = rows.length - keep.length;
      this.store.set(this.table, keep);
      return { data: this.returning ? [] : null, error: null, count: removed };
    }
    throw new Error(`fake-db: unsupported mode ${this.mode}`);
  }
  then(resolve, reject) { return this.run().then(resolve, reject); }
}

export function createFakeDb() {
  const store = new Map();
  return {
    from(table) {
      if (!store.has(table)) store.set(table, []);
      return {
        select: (columns) => new Query(table, store, "select").select(columns),
        insert: (payload) => new Query(table, store, "insert", payload),
        insertIfAbsent: (payload, opts) => {
          const q = new Query(table, store, "insertIfAbsent", payload);
          q.conflict = opts?.onConflict;
          return q;
        },
        update: (payload) => new Query(table, store, "update", payload),
        delete: () => new Query(table, store, "delete"),
      };
    },
    _store: store,
  };
}