CREATE TABLE app.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'user',
  points integer NOT NULL DEFAULT 0,
  disabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login timestamptz
);

CREATE TABLE app.sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_id_idx ON app.sessions (user_id);

CREATE TABLE app.point_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  amount integer NOT NULL,
  reason text NOT NULL DEFAULT '管理员发放',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX point_logs_user_id_idx ON app.point_logs (user_id);
CREATE INDEX point_logs_created_at_idx ON app.point_logs (created_at);

CREATE TABLE app.workspaces (
  user_id uuid PRIMARY KEY,
  rev integer NOT NULL DEFAULT 0,
  tasks_json text NOT NULL DEFAULT '[]',
  goals_json text NOT NULL DEFAULT '[]',
  review_json text NOT NULL DEFAULT '{}',
  data_json text NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE app.ai_config (
  id integer PRIMARY KEY,
  api_key text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT 'deepseek-chat',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text
);

CREATE TABLE app.admin_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id uuid NOT NULL,
  admin_username text NOT NULL,
  action text NOT NULL,
  target text NOT NULL DEFAULT '',
  details text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_logs_created_at_idx ON app.admin_logs (created_at);

CREATE TABLE app.rate_limits (
  key text PRIMARY KEY,
  window_start bigint NOT NULL,
  count integer NOT NULL DEFAULT 0
);