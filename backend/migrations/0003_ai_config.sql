-- AI 服务配置由管理员通过中转后端写入，仅通过管理员接口读取状态。
CREATE TABLE IF NOT EXISTS ai_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  api_key TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT 'deepseek-chat',
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT
);
