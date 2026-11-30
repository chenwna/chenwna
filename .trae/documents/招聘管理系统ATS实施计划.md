# 招聘管理系统（ATS）实施计划

## 一、总结

在妙搭（Miaoda/Spark）创建一个 `full_stack` 应用「招聘管理系统（ATS）」，采用**本地代码开发**：`lark-cli apps +create` → `+init` 拉取仓库 → 本地写前后端代码 → 外部 MySQL 承载业务数据 → `git push` + `+release-create` 发布上线。

按需求文档 [招聘管理系统（ATS）落地方案](file:///workspace/.uploads/e6e205ca-a2db-4630-9ad8-65ec26967342_招聘管理系统（ATS....txt) 全量实现 M1–M5：24 张表、18 个管理端页面、6 个候选人端页面、公开/管理两组 API、13 类通知模板、23 个权限点、全链路审计与隐私治理。

**交付物**：`/workspace/ats` 应用仓库、`schema.sql` + 种子脚本、可运行的前后端、已发布 `online_url`、验收记录。

## 二、现状分析（已核实）

| 事实 | 证据 |
|---|---|
| 工作区为空仓库，仅 README 和上传的需求文档 | `/workspace` 目录、`git log` 只有 Initial commit |
| `lark-cli` 1.0.100 已安装，外部提供了 user access token | `ls /root/.nvm/.../lark-cli`、`LARKSUITE_CLI_USER_ACCESS_TOKEN` 已设置 |
| 当前 token **缺少** `spark:app:read` / `spark:app:write`，`apps +list` 返回 99991679 | `lark-cli apps +list --as user` 实测 |
| 设备码登录命令可用 | `lark-cli auth login --help` 支持 `--no-wait --json` / `--device-code` |
| MySQL 插件已安装，但 MCP 工具当前未连接（连接器为 `manual_token` + `ON_INVOKE`） | [connector.json](file:///data/user/plugins/trae-remote-official/mysql/1.0.1/connector.json)；`ToolSearch` 检索不到 mysql 工具 |
| 本沙箱无 MySQL 客户端/服务，3306 未监听 | `which mysql`、TCP 探测 |
| 妙搭平台数据库底层是 PostgreSQL，建表必须带 `_created_at` 等审计列 + RLS + `user_profile` | [lark-apps-db-execute.md](file:///data/user/plugins/trae-remote-official/lark/1.0.8/skills/lark-apps/references/lark-apps-db-execute.md) |
| 本地开发链路：`+create` → `+init` → `npm install && npm run dev` → commit/push → `+release-create` → `+release-get` | [lark-apps-local-dev.md](file:///data/user/plugins/trae-remote-official/lark/1.0.8/skills/lark-apps/references/lark-apps-local-dev.md) |
| `+init` 后必须读仓库 `.agents/skills/plugin-guide/SKILL.md`、`trigger-guide`、`authz-guide` | 同上，L97-L103 |
| 环境变量通过 `+env-set --key --value` 管理，online 需 `--yes` | [lark-apps-env.md](file:///data/user/plugins/trae-remote-official/lark/1.0.8/skills/lark-apps/references/lark-apps-env.md) |
| 自动化触发器支持 cron，最小间隔 30 分钟，创建默认 disabled | [lark-apps-automation.md](file:///data/user/plugins/trae-remote-official/lark/1.0.8/skills/lark-apps/references/lark-apps-automation.md) |

**用户已确认的决策**：本地代码开发；外部 MySQL（mysql 插件）；全量 M1–M5；MySQL 位置不确定，先按公网可访问实现；可配合完成 lark-cli 与 MySQL 两项授权。

## 三、关键架构决策

### 3.1 应用形态

- 应用名「招聘管理系统（ATS）」，`app_type=full_stack`，目录 `/workspace/ats`（不放在 `/workspace` 根，避免与现有 git 仓库混用）。
- 妙搭仅用三件事：**平台登录态**、**平台文件存储**（简历）、**部署发布**。业务数据全部落外部 MySQL。
- 平台自带的 PostgreSQL 不承载业务数据；`+db-*` 命令不用于业务表，`record-change` 触发器不可用（它监听平台 PG）。

### 3.2 数据层（外部 MySQL）

- 服务端新增 `mysql2` 连接池，配置从环境变量读取：`MYSQL_HOST`、`MYSQL_PORT`、`MYSQL_DATABASE`、`MYSQL_USER`、`MYSQL_PASSWORD`、`MYSQL_SSL`（可选）、`MYSQL_POOL_SIZE`。
- 连接参数 `timezone: 'Z'`、`charset: 'utf8mb4'`；所有 SQL 参数化；连接池全局单例。
- 使用连接器已配置的 database；若 `SHOW TABLES` 发现 24 个目标表名中任一已存在且不是本系统表，暂停并向用户确认「改名加 `ats_` 前缀」或「换新库」。
- 时间统一存 UTC `datetime(3)`，API 输出 ISO 8601（前端按 Asia/Shanghai 展示）。
- **不使用** PostgreSQL 的 RLS / `user_profile` / 复合类型；改为应用层守卫 + 归属校验（见 3.3）。
- MySQL 不建外键，只建唯一索引与查询索引，引用完整性由服务层保证（与文档只列索引/唯一约束一致）。

### 3.3 登录、身份与 RBAC

- 管理端身份来自妙搭平台登录态（脚手架 `userContext`，按 `authz-guide` 的实际字段读取）；`app_users.miaoda_user_id` 唯一映射平台用户。
- 首次登录引导：`app_users` 为空时，`GET /api/admin/me` 自动把当前平台用户落库并授予「系统管理员」角色；此后未分配角色的平台用户返回 403。
- RBAC 23 个权限码集中定义在 `shared/api.interface.ts`：`dashboard.view`、`analytics.view`、`application.view`、`application.sensitive.view`、`application.edit`、`application.screen`、`application.export`、`interview.manage`、`offer.view`、`offer.manage`、`offer.approve`、`company.manage`、`category.manage`、`job.manage`、`skill.manage`、`link.manage`、`user.manage`、`role.manage`、`notification.manage`、`audit.view`、`privacy.manage`、`settings.manage`、`portal.self`。
- 每个管理端接口加权限守卫；数据范围按 `user_roles.scope_company_id` 过滤；候选人接口只凭 `access_token` / `confirm_token` 访问自身数据，越权返回 403/404。
- 敏感字段（手机、邮箱、详细地址）列表与详情默认脱敏；`GET ...?reveal=true` 需 `application.sensitive.view` 并写审计。
- 候选人端匿名访问依赖应用可见范围设为 `public`（不带 `--require-login`）；管理接口不依赖隐藏菜单，全部服务端校验。

### 3.4 文件、通知、定时任务

- 简历走妙搭平台文件存储（按 `plugin-guide` 的 SDK）；MySQL `resumes` 表只存元信息 + 文件标识/URL；下载/预览返回带签名的临时链接。
- 上传三重校验：扩展名白名单 `pdf/doc/docx`、MIME 白名单、≤20MB；服务端二次校验并落库 `scan_status`。同一投递第二份主简历拒绝。
- 邮件用 `nodemailer` 读 `SMTP_HOST/PORT/USER/PASS/FROM`；未配置时 `notifications.status=channel_unconfigured`，站内通知照常落库，不伪造成功。
- Offer 过期：读时惰性判定 + 妙搭 cron 触发器 `*/30 * * * *`（`+automation-create --trigger-type cron --status enabled`，handler 按 `trigger-guide` 放置）批量标记过期、写审计、生成提醒。若平台不允许创建自动化，保留惰性判定并在交付说明中注明。
- 无短信通道：候选人身份=专属链接 token + 手机号/邮箱双要素核验。

### 3.5 前端

- 复用脚手架前端栈；补齐需求所需依赖：`echarts` + `echarts-for-react`、`antd`（表格）、`react-hook-form` + `zod`、`qrcode.react`、`react-router-dom`（若脚手架未自带）。
- 双端双壳：`CandidateLayout`（移动优先、720px 居中、米白纸感）与 `AdminLayout`（深墨蓝侧栏、冷灰内容区、面包屑）。
- 设计 token 写入 `AGENTS.md` 与 `web/src/styles/tailwind-theme.css`（按脚手架实际样式入口）：侧栏 `hsl(215 45% 16%)`、主色 `hsl(214 62% 32%)`、琥珀 `hsl(32 82% 48%)`、12px 圆角、表格紧凑、数字 `tabular-nums`；候选人端正文 15–16px、控件高度 ≥44px。
- 候选人首页 Hero 插画用 `GenerateImage` 生成后经 `+file-upload` 上传到应用文件存储，代码引用远端 URL（不提交本地图片）。

### 3.6 契约与错误

- `shared/api.interface.ts` 单点定义：投递状态（按文档 3.5 实际列出的 17 个状态，文档写 18 个但状态机只列 17 个，以状态机为准并集中定义）、Offer 审批状态 5 个、Offer 流程状态 9 个、面试结果、通知状态、23 个权限码、13 个模板码，配套 `as const` 数组 + 联合类型 + 中文标签 + 类型守卫；DTO 的 `@IsIn` 引用同数组。
- 服务端维护 `ALLOWED_TRANSITIONS` 白名单，非法跳转 400。
- 列表统一 `page/pageSize`（默认 20，上限 100）+ 筛选，返回 `{ items, total, page, pageSize }`。
- 统一异常格式 `{ code, message, details? }`；导出 CSV 流式输出并计算 SHA-256。

## 四、数据模型（24 张表，MySQL 8）

### 4.1 通用约定

- 表名、字段名沿用需求文档 3.3；`settings.key` 改为 `setting_key`（MySQL 保留字）。
- 主键 `id char(36) PRIMARY KEY`，应用层 `crypto.randomUUID()` 生成；种子脚本用固定 ID 便于幂等。
- 业务表审计列：`created_at datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)`、`updated_at datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)`、`created_by varchar(64)`、`updated_by varchar(64)`。
- 追加型日志表（`application_status_logs`、`offer_logs`、`audit_logs`、`notifications`、`data_exports`）只有 `created_at`。
- 枚举用 `varchar(32)`；JSON 用 `JSON`；金额 `decimal(12,2)`；布尔 `tinyint(1)`；长文本 `TEXT`；引擎 InnoDB、字符集 `utf8mb4`。

### 4.2 表清单

| 分组 | 表 | 关键约束/索引 |
|---|---|---|
| 组织与招聘配置 | `companies` | `uk_companies_name(name)`、`idx_companies_status` |
| | `job_categories` | `idx_job_categories_parent(parent_id)`、`idx_job_categories_status` |
| | `jobs` | `idx_jobs_company_status(company_id,status)`、`idx_jobs_category(category_id)`、`idx_jobs_status_created(status,created_at)` |
| | `skills` | `uk_skills_name(name)` |
| | `job_skills` | PK `(job_id,skill_id)`、`idx_job_skills_skill(skill_id)` |
| | `apply_links` | `uk_apply_links_token(token)`、`idx_apply_links_job_status(job_id,status)` |
| 候选人域 | `candidates` | `idx_candidates_phone(phone)`、`idx_candidates_email(email)`、`idx_candidates_phone_email(phone,email)`，`is_anonymized` |
| | `applications` | `uk_applications_access_token(access_token)`，索引 `(status,submitted_at)`、`(job_id,status)`、`(candidate_id)`、`(company_id)` |
| | `resumes` | `uk_resumes_application(application_id)` |
| | `application_status_logs` | `idx_status_logs_app_created(application_id,created_at)` |
| | `interviews` | `idx_interviews_app(application_id)`、`idx_interviews_scheduled(scheduled_at)`、`idx_interviews_status(status)` |
| Offer | `offers` | `uk_offers_no(offer_no)`、`uk_offers_confirm_token(confirm_token)`、索引 `(application_id)`、`(approval_status,offer_status)`、`(expires_at,offer_status)` |
| | `offer_logs` | `idx_offer_logs_offer_created(offer_id,created_at)` |
| 通知 | `notification_templates` | `uk_notification_templates_code(code)` |
| | `notifications` | `idx_notifications_app_created(application_id,created_at)`、`idx_notifications_status(status)` |
| 权限 | `app_users` | `uk_app_users_miaoda_user(miaoda_user_id)` |
| | `roles` | `uk_roles_code(code)` |
| | `permissions` | `uk_permissions_code(code)` |
| | `role_permissions` | PK `(role_id,permission_id)` |
| | `user_roles` | `idx_user_roles_user(user_id)`、`idx_user_roles_role(role_id)`、`scope_company_id` 可空 |
| 治理 | `audit_logs` | `idx_audit_created(created_at DESC)`、`idx_audit_operator(operator_id)`、`idx_audit_module_action(module,action)`、`idx_audit_object(object_type,object_id)` |
| | `privacy_requests` | `idx_privacy_status_created(status,created_at)` |
| | `data_exports` | `idx_exports_created(created_at)` |
| | `settings` | `setting_key varchar(64) PRIMARY KEY`、`value JSON` |

### 4.3 种子数据

- 3 公司、6 职位分类（含二级）、8 职位、12 技能、每个职位关联 3–5 技能。
- 60 条候选人/投递，分布在 14/30 天时间窗，状态覆盖完整漏斗；对应约 15 场面试、8 个 Offer（草稿/待审批/已通过/已发送/已确认/已过期/已归档）、若干通知、审计、隐私申请、导出记录。
- 5 个系统角色 + 23 个权限 + 角色权限映射；`app_users` 不预置（首次登录引导创建系统管理员）。
- 13 个通知模板默认文案与变量。
- 种子脚本 `server/scripts/seed.ts` 幂等（固定 UUID + `INSERT ... ON DUPLICATE KEY UPDATE`），不执行 DROP/DELETE。

## 五、API 与页面

### 5.1 API

按需求文档第四部分实现，分两组：

- 公开/候选人：`GET /api/public/jobs`、`GET /api/public/apply-links/:token`、`POST /api/public/applications`、`POST /api/public/portal/lookup`、`GET /api/public/portal/:token`、`POST /api/public/offers/:confirmToken/respond`、`POST /api/public/privacy-requests`、`GET /api/public/privacy-requests/:token`。
- 管理端：applications/interviews/offers/approvals/companies/job-categories/jobs/skills/links/users/roles/permissions/audit/exports/notification-templates/notifications/privacy-requests/analytics/settings/me，路径与动作按文档第四部分。
- 新增：`GET /api/health`（应用存活）、`GET /api/health/db`（`SELECT 1`，用于 MySQL 连通性门禁）、`GET /api/admin/me` 内首次登录引导。
- 候选人门户查询接口加同一 IP 频率限制（内存滑动窗口即可，单实例够用）。

### 5.2 页面

- 候选人端 6 页：`/`、`/apply/:token`（四步表单）、`/apply/success`、`/portal`、`/portal/:token`、`/offers/respond/:token`。
- 管理端 18 页：`/admin`、`/admin/applications`、`/admin/applications/:id`、`/admin/interviews`、`/admin/offers`、`/admin/offers/:id`、`/admin/approvals`、`/admin/analytics`、`/admin/links`、`/admin/companies`、`/admin/jobs`、`/admin/skills`、`/admin/users`、`/admin/roles`、`/admin/notifications`、`/admin/audit`、`/admin/privacy`、`/admin/settings`。
- 审批人登录后 Sidebar 只显示「审批中心」；菜单按权限裁剪，但接口权限独立校验。

### 5.3 目标目录（以 `+init` 实际脚手架为准，等价映射）

```
/workspace/ats/
  AGENTS.md                      # 设计基线与实现约定
  shared/api.interface.ts        # 状态/权限/模板契约
  server/
    src/database/mysql.service.ts
    src/common/{guards,decorators,filters,masking,rate-limit}.*
    src/modules/{public,auth,companies,categories,jobs,skills,links,
                 applications,interviews,offers,approvals,notifications,
                 analytics,users,roles,audit,privacy,settings}/
    scripts/schema.sql
    scripts/seed.ts
  web/
    src/layouts/{CandidateLayout,AdminLayout}.tsx
    src/pages/candidate/{Home,Apply,ApplySuccess,Portal,PortalDetail,OfferRespond}.tsx
    src/pages/admin/{Dashboard,Applications,ApplicationDetail,Interviews,Offers,
                     OfferDetail,Approvals,Analytics,Links,Companies,Jobs,Skills,
                     Users,Roles,Notifications,Audit,Privacy,Settings}.tsx
    src/styles/tailwind-theme.css
    src/router.tsx
```

若脚手架目录不同（如 `client/`、`src/app/`），执行时按同一模块边界迁移，不改变功能划分。

## 六、实施步骤

### Step 0：授权与连通性门禁（必须先做）

1. 调用 `RequestAuthorization`，service=`trae-remote-official:lark::feishu`，scopes=`["spark:app:read","spark:app:write"]`。若未解决，执行 `lark-cli auth login --scope "spark:app:read spark:app:write" --no-wait --json`，把 `verification_url` 展示给用户，用户确认后 `lark-cli auth login --device-code <device_code>`。
2. 调用 `RequestAuthorization`，service=`trae-remote-official:mysql::mysql`，scopes=`[]`；授权后用 ToolSearch 找 mysql 工具，执行 `SELECT VERSION(), DATABASE()`、`SHOW TABLES`。
3. 向用户收集 MySQL 连接信息（host/port/database/user/password），写入应用 dev/online 环境变量（`+env-set`，密码走 stdin/`@file`，不落 git、不回显）。
4. 用 `lark-cli apps +create --name "招聘管理系统（ATS）" --app-type full_stack --description "..."` 创建应用，记录 `app_id`。
5. `lark-cli apps +init --app-id <app_id> --dir ./ats`，`cd /workspace/ats`。
6. 读 `.agents/skills/plugin-guide/SKILL.md`、`authz-guide`、`trigger-guide`，确认服务端框架、用户上下文、文件 SDK、自动化 handler 约定。
7. **连通性门禁**：实现最小 `GET /api/health/db`，本地 `npm run dev` 验证；发布一次到线上并请求该接口，确认妙搭运行时能连 MySQL。不通则停止并请用户选择：开放 MySQL 公网访问 / 改用妙搭 PostgreSQL。不得静默切换数据源。

### Step 1：骨架与设计基线

- 建 `AGENTS.md` 设计 token 与 `tailwind-theme.css`；建 CandidateLayout / AdminLayout、路由表、全部页面空态。
- 生成招聘 Hero 插画 → `+file-upload` → 代码引用远端 URL。
- 验收：预览中所有入口可点，空态文案真实。

### Step 2：数据与基础设施

- 执行 `server/scripts/schema.sql` 建 24 表与索引；执行 `seed.ts` 灌示例数据。
- 写 `shared/api.interface.ts`、`MysqlService`、RBAC 守卫、审计服务、通知服务、设置服务、脱敏工具。
- 验收：`SHOW TABLES`=24；`GET /api/public/jobs` 返回 8 个在招职位；首次管理员登录成功并落库。

### Step 3：招聘配置

- 公司、职位分类树、职位、技能 CRUD 与启停校验；删除保护（有职位/被引用）。
- 验收：能创建公司/分类/职位/技能，并看到关联关系。

### Step 4：投递链接与二维码

- 按职位生成链接（渠道/活动参数）、有效期 90 天、二维码预览/下载、延长/关闭、累计投递量。
- 验收：拿到可扫码链接，打开进入投递页。

### Step 5：候选人投递

- 四步表单、地区三级联动、工作经历增删、技能多选、简历校验上传、重复投递识别与补充投递、失效态、成功凭证（编号 + 进度链接 + 二维码）。
- 验收：手机端 390px 完成一次真实投递，简历与元信息落库。

### Step 6：候选人门户

- 手机号+邮箱核验查询、投递详情、状态时间线、面试卡、Offer 接受/放弃、通知记录、隐私申请。
- 验收：候选人全生命周期可查，错误双要素返回统一提示。

### Step 7：后台投递管理与面试

- 列表筛选/脱敏/分页、批量初筛（二次确认）、CSV 导出并写 `data_exports`、详情页资料/状态流转/匹配分/时间线/通知。
- 面试管理：列表 + 日历视图、新建/改期/取消并触发通知。
- 验收：可从待初筛推进到待录用；非法状态跳转 400。

### Step 8：Offer 与审批

- Offer 创建/编辑、提交审批、审批中心（通过/驳回/退回）、发送、候选人确认、取消/归档、过期（惰性 + cron）。
- 验收：跑通「草稿→待审批→通过→发送→候选人确认/放弃/过期」全链路，审批记录时间线完整。

### Step 9：通知

- 13 个场景触发点、模板管理（变量插入/启停）、发送记录、失败原因、重发、SMTP 状态展示。
- 验收：每个关键状态变更都有可追溯通知；未配置 SMTP 显示「渠道未配置」。

### Step 10：数据分析与匹配度

- `overview` 单接口并行聚合 + 10 类图表 + 匹配权重配置 Dialog 与重算。
- 验收：看板数据与种子数据一致，口径按文档 3.8。

### Step 11：治理与验收

- 用户/角色/权限 UI、审计日志与导出记录（只读）、隐私审核与匿名化执行、系统设置。
- 逐条跑需求文档第六部分测试矩阵；修缺陷。
- 验收：权限矩阵逐项通过；匿名化后姓名/手机/邮箱/地址/工作经历清空、简历删除、统计与审计保留。

### Step 12：发布

- 分阶段 commit/push `sprint/default`；最终 `+release-create --apply-reason "<与用户确认的理由>"`，`+release-get` 轮询到 `finished`。
- `+access-scope-set --scope public`（候选人免登录）；若平台要求登录才能访问，改为 `tenant` 并在交付说明中标注候选人需登录。
- 交付 `online_url` 并做线上冒烟（`/api/public/jobs`、投递、门户、管理端 401）。

## 七、验证与验收

1. **构建**：脚手架自带的 typecheck/build 全绿；新增页面/Controller/Module 已接入真实路由。
2. **数据库**：24 表存在；索引抽查；种子数量符合 4.3；关键查询 `EXPLAIN` 命中索引。
3. **接口**：curl 冒烟公开接口；管理接口未登录 401、无权限 403、候选人 token 越权 403。
4. **浏览器**：390px 手机端投递全流程；桌面端管理端列表/详情/审批；Offer 确认页；空态/错误态/加载态。
5. **验收矩阵**：需求文档第六部分逐项打勾（表单、上传、权限、状态、Offer、通知、审计、匿名化、移动端、分页/时区）。
6. **发布**：`+release-get` 为 `finished`；线上冒烟通过；可见范围符合候选人访问需要。

## 八、假设、偏离与风险

| 项 | 处理 |
|---|---|
| 外部 MySQL 替代 PostgreSQL | 按用户决策执行；放弃 RLS/`user_profile`，改应用层 RBAC + 参数化 SQL + 归属校验；审计/统计照常落 MySQL |
| MySQL 是否可被妙搭云端访问 | Step 0 门禁验证；不通则暂停，由用户在「开放公网 / 改回妙搭 PG」中决策 |
| 平台登录对匿名候选人的影响 | 优先 `scope=public`；若平台强制登录，候选人需飞书账号，作为已知偏离说明 |
| 自动化触发器 | cron 走平台触发器；不可用时仅惰性过期，并在交付说明标注 |
| SMTP 未配置 | 落 `channel_unconfigured` + 站内通知，不伪造成功 |
| 无短信/病毒扫描 | 专属链接 + 双要素；扩展名/MIME/20MB 三重校验 |
| 导出文件 | 不进文件存储；记录人/时间/字段/条数/文件名/SHA-256，CSV 浏览器下载 |
| 新增用户 | 平台已有账号 + 应用角色，不创建平台账号 |
| 登录失败/退出审计 | 平台托管，只记录可观测的登录成功与后台访问 |
| 24 表 + 60 接口 + 24 页工作量大 | 按 M1–M5 分阶段 commit/push；每步可独立验证，避免一次性大爆炸 |

## 九、交付物清单

- `/workspace/ats`：妙搭 full_stack 应用源码（前后端、shared 契约、AGENTS.md）。
- `server/scripts/schema.sql`：24 张表 DDL。
- `server/scripts/seed.ts`：幂等示例数据。
- 发布成功的 `online_url` 与可见范围设置。
- 验收结果：构建、DB、接口、浏览器、权限矩阵、线上冒烟。
