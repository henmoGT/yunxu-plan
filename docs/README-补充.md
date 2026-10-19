# README 补充章节

> 根目录 `README.md` 当前被进程占用无法写入，先把以下章节暂存于此。解除占用后请合并进 `README.md`。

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
