# 招聘管理系统（ATS）实现约定

## 1. 定位

妙搭（Miaoda）`full_stack` 应用模板 + **外部 MySQL** 业务库。内置 PostgreSQL 不承载业务数据；平台登录态、文件存储与发布在 `platform` 模式下接入。

## 2. 技术栈

- 服务端：NestJS 10（`@lark-apaas/fullstack-nestjs-core` 脚手架）+ mysql2 连接池
- 客户端：React 19、Vite、Tailwind 4、shadcn/ui、ECharts、React Router 7
- 共享契约：`shared/api.interface.ts`（投递状态、Offer 状态、23 个权限码、13 个模板码、匹配权重）
- 数据库：MySQL 8 / MariaDB 10.11，24 张表，DDL 在 `server/database/schema.sql`

## 3. 本地运行

```bash
cp .env.example .env.local      # 填写 MYSQL_*；APP_BASE_URL=http://localhost:8080；CLIENT_BASE_PATH=/
npm install
npm run db:seed                 # 建表 + 幂等种子数据
npm run dev:server              # http://localhost:3000
CLIENT_BASE_PATH=/ npm run dev:client   # http://localhost:8080
```

- `npm run type:check`：前后端类型检查
- `npm run build:client` / `npm run build:server`
- `npm run db:schema`：只建表

## 4. 演示账号（本地模式）

管理端通过请求头 `x-dev-user-id` 切换身份，前端顶栏下拉即可切换：

| 身份 | x-dev-user-id | 角色 |
|---|---|---|
| 陈系统 | `u-admin` | 系统管理员（全部权限） |
| 林招聘 | `u-recruiter` | 招聘管理员 |
| 周审批 | `u-approver` | 审批人（仅审批中心） |
| 吴审计 | `u-auditor` | 审计查看员 |
| 候选人 | `u-candidate` | 候选人 |

前端默认 `u-admin`；换人后刷新管理端即可看到按权限裁剪的菜单与接口 403 校验。

## 5. 目录与模块

```
server/
  database/mysql.service.ts       # 连接池、query/execute/transaction
  database/schema.sql             # 24 张表
  scripts/seed.ts                 # 示例数据（3 公司 / 8 职位 / 60 投递 / 15 面试 / 8 Offer）
  common/
    auth/                         # 身份适配、权限守卫、首次登录引导
    services/                     # 审计、通知、设置、文件、匹配分
    utils/                        # 脱敏、CSV、时间、Token、匹配算法
  modules/
    auth health public
    companies categories jobs skills links
    applications interviews offers approvals
    notifications analytics users roles audit privacy settings
client/src/
  layouts/                        # CandidateLayout / AdminLayout
  pages/candidate/                # 首页、投递、成功、门户、Offer 确认
  pages/admin/                    # 18 个管理端页面
  components/common/              # 状态徽标、分页、指标卡、图表
shared/api.interface.ts           # 前后端唯一契约
```

## 6. 关键约定

- **状态机**：服务端只允许 `shared/api.interface.ts` 中 `ALLOWED_TRANSITIONS` 的流转，非法跳转 400。
- **权限**：所有管理端接口用 `@RequirePermissions(...)`；菜单裁剪只是体验，接口独立校验。
- **数据范围**：`user_roles.scope_company_id` 为空表示全部公司；投递查询按公司范围过滤。
- **候选人访问**：只凭 `access_token` / `confirm_token`，越权 403/404；门户查询手机号+邮箱双要素并按 IP 限流。
- **敏感字段**：默认脱敏；`?reveal=true` 需 `application.sensitive.view` 并写 `reveal_sensitive` 审计。
- **文件**：扩展名 + MIME + 20MB 三重校验；`STORAGE_DRIVER=local` 存 `uploads/`，`platform` 走妙搭文件服务。
- **通知**：SMTP 未配置写 `channel_unconfigured`，站内通知照常落库，不伪造成功。
- **Offer 过期**：读取时惰性判定 + 服务内 30 分钟定时任务；接入妙搭后可由平台 cron 触发 `expireOffers()`。
- **审计**：关键动作成功/失败都写 `audit_logs`，无删除接口，默认保留 2 年。
- **隐私**：审核通过后事务内匿名化候选人、关闭投递、删除简历、脱敏通知正文，保留统计与审计。

## 7. 设计基线

- 后台：深墨蓝侧栏 `hsl(215 45% 16%)`、主色 `hsl(214 62% 32%)`、琥珀 `hsl(32 82% 48%)`、冷灰内容底、12px 圆角、紧凑表格、`tabular-nums`
- 候选人端：米白纸感底 `#faf7f1`、墨蓝标题、单一琥珀高亮、正文 15–16px、控件高度 ≥44px
- 设计 token 写在 `client/src/tailwind-theme.css` 与本文第 7 节

## 8. 切到妙搭平台模式

1. 设置 `AUTH_MODE=platform`、`STORAGE_DRIVER=platform`。
2. 保留 `PlatformModule.forRoot()`（`server/app.module.ts` 已按 `AUTH_MODE` 条件导入），`configureApp` 在 `server/main.ts` 中按模式调用。
3. 平台登录态读取 `req.userContext.userId`，映射到 `app_users.miaoda_user_id`；空库首次登录自动授予系统管理员。
4. 文件改用平台 `FileService`（`StorageService` 已做可选注入）。
5. 发布走 `lark-cli apps +release-create`，候选人访问范围需 `+access-scope-set --scope public`。

## 9. 已知边界

- 无短信通道：候选人身份 = 专属链接 + 手机号/邮箱双要素。
- 无病毒扫描：仅扩展名/MIME/大小校验并落库。
- 登录失败/退出由平台托管，应用只记录可观测的登录成功与后台访问。
- 导出 CSV 由浏览器下载，只记录导出元信息与 SHA-256，不归档文件。
- 新增用户 = 平台已有账号 + 应用角色，不创建平台账号。
