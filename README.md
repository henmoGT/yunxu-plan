# 云序计划

面向学生日常的一站式个人成长管理单页应用：任务、计划、习惯、复盘和 AI 助手收进同一页，手机优先、打开即用。

- 公开体验：https://yunxu-plan-1lvhhwq864g.qoder.zone
- 介绍帖：https://tianchi.aliyun.com/forum/post/1105573

## 功能

- **今日台**：今日结论卡（完成环、下一项、时间冲突提示）、今日任务、快速记录
- **计划**：长期目标、任务拆解与日程视图
- **成长复盘**：完成率、时间分配、复盘笔记
- **习惯打卡** 与 **灵感速记**
- **扩展模块**：健康管理、穿搭助手、知识积累
- **AI 计划助手**：给出草案、确认后才写入日程；「安排明天」「分析本周」一键调用；消耗积分，失败自动退还
- **积分与账号**：注册送 100 分；用户名 + 密码（PBKDF2 哈希存储）；工作区云端同步、JSON 导出备份
- **舒适体验**：护眼 / 浅色 / 深色三种显示模式、四种主题色、玻璃停靠栏底部导航、12 组微交互动效、Service Worker 离线外壳

## 技术架构

- **前端**：单页应用，视图切换、弹层、动效组件化驱动，样式消费统一设计令牌，主题即时切换（`web/index.html` + `web/sw.js`）
- **后端**：Deno Edge Function 承载全部业务接口（`functions/`），部署在 Qoder Sites 云端
- **数据库**：平台托管 Postgres（`schema.sql`，7 张表）；凭据由平台注入 Function，数据表私有，匿名访客无法直接读写，业务权限收敛在 Function 内
- **AI**：DeepSeek Key 仅存平台环境变量（Secrets），不出现在代码与前端；管理端只见「已配置」占位

## 目录结构

```
web/          前端单页与离线外壳
functions/    Deno Edge Function 后端
schema.sql    数据库表结构
dev/          本地路由断言测试
post-assets/  介绍帖配图（已隐去全部账号信息）
forum-post.md 介绍帖文案
```

## 本地验证

```bash
node dev/test.mjs   # 40 项本地路由断言
```

## 部署

通过 Qoder Desktop 的 Qoder Sites 发布（prepare → publish）。本目录即重新部署源；站点无固定有效期，暂停后可恢复。

## 安全说明

- 密码 PBKDF2 哈希存储；会话令牌 Cookie + Bearer 双通道
- 无事务环境下用单行 CAS 乐观锁保证积分原子性
- 站点管理员密码不公开；任何索要密码的行为都不可信