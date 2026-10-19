# 云序计划（yunxu-plan）

一套 AI 驱动的个人成长与计划管理 Web 应用。用户制定目标与计划、记录执行情况，系统持续采集计划与完成数据，由 AI 完成数据解读、计划调整和自然语言问答，形成「制定计划 → 执行 → 复盘 → AI 调整」的成长闭环。

## 核心功能

- **AI 计划助手**：一个入口内分「制定计划」和「调整计划」。制定计划按规则生成可编辑草案；调整计划读取长期目标、未来 7 天安排和最近完成情况，由 AI 给出调整建议。
- **AI 数据解读**：统计完成率、时间分配、冲突与负载，AI 输出总结、发现和可执行建议。
- **内嵌 AI 问答**：结合用户日程上下文回答问题，可把建议转成任务草稿，确认后写入日程。
- **任务与复盘**：任务增删改、完成勾选、时间冲突检测、每日负载分析、长期目标、习惯打卡、灵感速记。任务、目标、复盘以及健康、习惯、灵感、穿搭、知识等通过 `/api/workspace` 按登录用户同步到 D1。
- **账户与积分**：注册登录、PBKDF2 密码哈希、Token 会话、服务端积分余额与流水、管理员发放积分。
- **管理后台**：用户列表、积分发放、禁用/启用、删除用户。

## 产品设计原型与当前实现范围

项目最初的设计构想是一个个人成长工作台（workbuddy），覆盖 13 个模块。当前版本优先落地与「成长闭环」最相关的部分，其余模块作为后续规划。

| 模块 | 初始构想 | 当前状态 |
| --- | --- | --- |
| 启动页 | 日期、问候语、每日金句 | 已实现 |
| 首页仪表盘 | 今日任务、灵感速记、每日英语、双模式信息流 | 部分实现（任务、进度、快捷入口） |
| 计划任务中心 | 今日清单、本周计划、长期目标 | 已实现 |
| 每日复盘 | 完成进度、问题卡点、明日方案 | 已实现 |
| 灵感随笔 | 标签分类、时间线、快捷新增 | 基础版（记录、删除） |
| 英文积累 | 每日一句 / 单词 / 阅读 / 写作 | 基础版（每日内容 + 学习打卡） |
| 视觉灵感 | 影视、艺术、展览、设计，配色与构图 | 基础版（每日推荐 + 配色复制） |
| 健康管理 | 食谱、BMI/TDEE、运动、视频跟练、热力图 | 部分实现（BMI/TDEE、运动记录、28 天热力图） |
| AI 穿搭 | 衣橱、天气穿搭、图片分析 | 部分实现（衣橱、规则穿搭） |
| 阅读日记 | 书籍、进度、打卡、笔记 | 基础版（书架 + 进度 + 打卡） |
| 零时闲话铺 | 夜间 AI 闲聊，每日清空 | 规划中（当前由云序助手问答替代） |
| 游戏化激励 | 金币、心愿兑换、连续打卡 | 部分实现（积分、连续打卡） |
| 移动端导航 | 5 tab + 中央加号、快捷菜单 | 已实现（4 tab + 中央加号 + 快捷菜单） |

### 设计取舍

初版原型有 13 个模块，如果全部铺开，容易变成「功能很多但都不深」的演示。当前版本先把「目标 → 计划 → 执行 → 复盘 → AI 调整」这条闭环做完整：

- AI 负责数据解读、计划调整和自然语言问答；
- 计划草案必须由用户确认后才写入；
- 积分只作为产品机制，不替代核心价值。

英文积累、视觉灵感和阅读日记已提供基础版，零时闲话铺保留为后续扩展方向。

## 技术架构

| 层 | 技术 |
| --- | --- |
| 前端 | `index.html` 单文件 SPA（原生 JavaScript + CSS） |
| 后端 | Cloudflare Workers（JavaScript） |
| 数据库 | Cloudflare D1（SQLite） |
| AI | DeepSeek API（OpenAI 兼容接口） |
| 认证 | PBKDF2 密码哈希 + 数据库会话 Token（7 天有效） |

## 目录结构

```
yunxu-plan/
├── index.html                 前端单页应用
├── 启动演示.bat               本地一键启动脚本
├── .assetsignore              Worker 静态资源忽略规则
└── backend/
    ├── src/index.js           Worker 路由入口
    ├── src/api/               register / login / points / admin / ai
    ├── src/utils/             auth / password / token / response
    ├── schema.sql             D1 建表语句
    ├── wrangler.jsonc         Workers + D1 配置
    └── .dev.vars              本地环境变量（已忽略，不提交）
```

## 本地运行

前置：Node.js 18+，安装依赖后使用 Wrangler。

```powershell
cd backend
# 在 backend 目录下创建 .dev.vars（内容见下方）
npx wrangler dev
```

浏览器打开 <http://127.0.0.1:8787/>。也可以直接双击项目根目录的 `启动演示.bat`。

本地 `backend/.dev.vars` 示例：

```
ADMIN_USERNAMES=admin
DEEPSEEK_API_KEY=sk-你的key
```

## 部署到 Cloudflare

```powershell
cd backend
npx wrangler login
npx wrangler d1 execute yunxu-db --remote --file=schema.sql
npx wrangler secret put ADMIN_USERNAMES
npx wrangler deploy
```

部署完成后访问 `https://backend.<你的 workers.dev 子域>.workers.dev`。

## 管理员初始化

管理员不是写死的账号密码，而是由服务端环境变量 `ADMIN_USERNAMES` 指定（可逗号分隔多个）。用该用户名正常注册并登录后，服务端会将其角色升级为 `admin`。管理员权限始终在服务端校验。

## AI Key 配置

两种方式任选其一：

1. 管理后台「AI 服务配置」填写 DeepSeek Key，保存在本机浏览器，发请求时传给后端。
2. 服务端配置 `DEEPSEEK_API_KEY`（本地 `.dev.vars` 或 `wrangler secret`）。

密钥不会写入仓库。

## 主要接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/register` | 注册并返回 Token |
| POST | `/api/login` | 登录 |
| POST | `/api/logout` | 注销并删除会话 |
| GET | `/api/me` | 当前用户 |
| GET | `/api/points` | 积分余额与流水 |
| POST | `/api/points/change` | 积分增减（服务端记账） |
| GET | `/api/workspace` | 读取当前用户的任务/目标/复盘及扩展数据快照 |
| PUT | `/api/workspace` | 保存全量快照（`baseRev` 版本冲突检测） |
| POST | `/api/ai/analyze` | AI 数据解读 |
| POST | `/api/ai/adjust` | AI 计划调整 |
| POST | `/api/ai/chat` | AI 问答 |
| GET | `/api/admin/users` | 用户列表（管理员） |
| POST | `/api/admin/grant` | 发放积分（管理员） |
| POST/DELETE | `/api/admin/users/:username` | 禁用/删除用户（管理员） |

## 数据表

- `users`：账号、密码哈希、角色、积分、禁用状态、注册/登录时间
- `sessions`：登录 Token 会话
- `point_logs`：积分变动流水
- `workspaces`：按用户保存的全量数据快照（任务、目标、复盘、健康、习惯、灵感、穿搭、知识；`rev` 版本号）

## 已知限制

- `workers.dev` 域名在中国大陆直连不稳定，比赛演示建议使用本地 `wrangler dev` 或后续迁移国内云主机。
- 暂未实现积分商城、充值、用户转账。
- AI 功能需要有效的 DeepSeek Key。

## 版本说明

本仓库（`yunxu-plan`）是云序计划的正式实现。`henmoGT/yunxu` 为早期 React + Express 参考版本，不作为比赛提交版本。

## 团队信息

- 队伍名称：待填写
- 成员：待填写
- 学校 / 学院：待填写
- 联系方式：待填写

## 环境变量

| 变量 | 必填 | 说明 |
| --- | --- | --- |
| `ADMIN_USERNAMES` | 是 | 管理员用户名，多个用逗号分隔 |
| `DEEPSEEK_API_KEY` | 否 | DeepSeek Key，也可在管理后台「AI 服务配置」填写 |
| `DEEPSEEK_MODEL` | 否 | 默认 `deepseek-chat` |

模板见 `backend/.dev.vars.example`，复制为 `backend/.dev.vars` 后填写。`.dev.vars` 已被 `.gitignore` 忽略，不会提交到仓库。

## 依赖清单

- Node.js 18+
- Wrangler 4.x（`backend/package.json` 的 devDependencies）
- Vitest + `@cloudflare/vitest-plugin`（测试）
- 运行时无额外 npm 依赖，使用 Workers 内置能力与 DeepSeek HTTP API

## 测试

```powershell
cd backend
npx vitest run
```

测试覆盖：状态接口、未登录访问 `/api/me`、未知接口返回 404、注册参数校验。当前 4 个测试全部通过。

## 演示与评审

- 现场评审使用本地 `npx wrangler dev`，不需要公网地址。
- 本地访问地址：<http://127.0.0.1:8787/>
- 管理员账号由 `ADMIN_USERNAMES` 指定；普通用户可现场注册。
- 在线演示为可选加分项，本项目当前不依赖公网演示地址。
