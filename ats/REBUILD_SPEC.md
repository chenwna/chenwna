# ATS 重建契约（内部）

## 通用
- 栈：NestJS + mysql2 raw SQL；React 19 + Vite + shadcn/ui + Tailwind4 + ECharts + React Router7。
- 数据库：`server/database/schema.sql`（24 表）；共享状态/权限：`shared/api.interface.ts`。
- 公共能力：`MysqlService`、`AuthzService`、`AuditService`、`SettingsService`、`NotificationService`、`StorageService`、`MatchScoreService`。
- 鉴权：本地模式请求头 `x-dev-user-id`；`@RequirePermissions('code')` 守卫。
- 演示用户：u-admin(系统管理员)、u-recruiter(招聘管理员)、u-approver(审批人)、u-auditor(审计员)、u-candidate(候选人)。

## 管理端 API
- auth: GET `/api/admin/me`；GET `/api/admin/dev-users`
- health: GET `/api/health`；GET `/api/health/db`
- companies: GET/POST `/api/admin/companies`；PATCH/DELETE `/:id`
- job-categories: GET/POST `/api/admin/job-categories`；PATCH/DELETE `/:id`
- jobs: GET/POST `/api/admin/jobs`；GET/PATCH/DELETE `/:id`（GET 返回 skills/skillIds）
- skills: GET/POST `/api/admin/skills`；PATCH/DELETE `/:id`（被引用时改为禁用）
- links: GET/POST `/api/admin/links`；PATCH `/:id` {action:'extend'|'close',days}
- applications: GET `/api/admin/applications`（status,keyword,jobId,companyId,educationLevel,startDate,endDate,page,pageSize；脱敏）；POST `batch-screen` {ids,result:'pass'|'fail'}；POST `export` {filters}（CSV）；GET `/:id?reveal=true`；PATCH `/:id`；POST `/:id/status` {toStatus,note}；GET `/:id/resume/download`；POST `/:id/resume/replace`；GET `/:id/match`
- interviews: GET/POST `/api/admin/interviews`；PATCH/DELETE `/:id`；POST `/:id/result`
- offers: GET/POST `/api/admin/offers`；POST `expire-now`；GET/PATCH `/:id`；POST `/:id/submit|send|cancel|archive|confirm-onboard`
- approvals: GET `/api/admin/approvals?tab=pending|handled`；GET `/:id`；POST `/api/admin/offers/:id/approve|reject|return` {comment}
- notifications: GET `/api/admin/notification-templates`；PUT `/:code`；GET `/api/admin/notifications`；POST `/:id/resend`；GET `/api/admin/notification-channel-status`
- analytics: GET `/api/admin/dashboard`；GET `/api/admin/analytics/overview?startDate&endDate&companyId&jobId`
- users: GET/POST `/api/admin/users`；PATCH/DELETE `/:id`（列表含 role_ids/role_names/role_codes）
- roles: GET `/api/admin/roles`（含 permission_codes/member_count）；GET `/api/admin/permissions`；POST/PATCH/DELETE `/api/admin/roles/:id`；PUT `/roles/:id/permissions` {permissionIds}；GET `/roles/:id/members`；POST `/api/admin/user-roles`；DELETE `/user-roles/:id`
- audit: GET `/api/admin/audit-logs`；GET `/api/admin/exports`
- privacy: GET `/api/admin/privacy-requests`；POST `/:id/review` {decision:'approved'|'rejected',note}；POST `/:id/execute` {method:'delete'|'anonymize',reason}
- settings: GET/PUT `/api/admin/settings` {offerValidDays,matchWeights,maskPolicy,notificationChannelNote}

## 公开 API
- GET `/api/public/jobs?keyword&companyId`（含 apply_token、company_name、skill_names、description）
- GET `/api/public/companies`；GET `/api/public/skills`
- GET `/api/public/apply-links/:token`（失效 410/404）
- POST `/api/public/applications`（校验姓名/性别/年龄16-70/民族/政治面貌/地区/学历/学校/专业/邮箱/手机/期望薪资/工作经历/自述1000；重复返回 400 code=DUPLICATE_APPLICATION + existingAccessToken/parentApplicationId；返回 applicationId/applicationNo/accessToken/portalUrl）
- POST `/api/public/applications/:id/resume`（multipart file，header x-access-token；pdf/doc/docx，MIME，≤20MB；已有主简历 400）
- POST `/api/public/portal/lookup` {phone,email}（同 IP 10 次/分钟；无结果 404）
- GET `/api/public/portal/:token`（状态/时间线/面试/Offer/通知/隐私/简历，脱敏）
- GET `/api/public/offers/:confirmToken`；POST `/api/public/offers/:confirmToken/respond` {action:'accept'|'decline'}
- POST `/api/public/privacy-requests` {accessToken,type,reason}；GET `/api/public/privacy-requests/:token`

## 种子
- 3 公司、6 分类（2 父+4 子）、8 职位（7 open，1 paused）、12 技能、每职位 3-4 技能、8 投递链接（90 天）
- 60 候选人/投递，状态分布：submitted 8、screening 7、screening_passed 9、screening_failed 5、interview_mode_pending 4、interview_scheduling 3、first_interview_passed 4、first_interview_failed 2、further_evaluation 2、pending_hire 3、offer_sent 3、offer_confirmed 2、hired 2、not_hired 3、candidate_withdrawn 2、closed 1
- 45 简历（指向 `/uploads/seed/sample.pdf`，脚本生成该文件）
- 15 面试、8 Offer（draft/pending_approval/sent/approved/expired/confirmed/archived）、13 模板、5 角色、23 权限、5 演示用户、通知 130+、3 隐私申请、2 导出、设置默认值
- ID 固定且 36 字符：`prefix.padEnd(8,'0') + '-0000-4000-8000-' + 12位序号`

## 前端
- 路由：候选人 `/`、`/apply/:token`、`/apply/success`、`/portal`、`/portal/:token`、`/offers/respond/:token`；管理端 `/admin` + applications/:id、interviews、offers/:id、approvals、analytics、links、companies、jobs、skills、users、roles、notifications、audit、privacy、settings。
- 通用组件：`@/components/common/{StatusBadge,PageHeader,Pagination,EmptyState,LoadingBlock,MetricCard,Chart}`；`useAuth` 提供 `me/devUsers/loading/error/devUserId/setDevUserId/refresh/can`；`http` axios baseURL `/api` 自动带 `x-dev-user-id`；`qs` 拼查询；`getApiErrorMessage`；format: `fmtDate/fmtDateTime/fmtMoney/fmtSalary/relativeHours/downloadBlob/copyText`。
- 管理端默认 u-admin；顶栏可切换演示账号；菜单按权限裁剪。
- 设计：后台深墨蓝侧栏 hsl(215 45% 16%)、主色 hsl(214 62% 32%)、琥珀 hsl(32 82% 48%)、12px 圆角；候选人端米白 #faf7f1、控件 ≥44px。
