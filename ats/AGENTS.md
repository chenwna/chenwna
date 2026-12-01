# 招聘管理系统（ATS）

妙搭 full_stack 模板 + 外部 MySQL。业务数据全部在 MySQL；`AUTH_MODE=local` 时用 `x-dev-user-id` 演示身份，`platform` 时走妙搭登录态。

## 本地运行

```bash
npm install
npm run db:seed          # 建 24 表 + 演示数据
npm run dev:server       # http://localhost:3000
CLIENT_BASE_PATH=/ npm run dev:client   # http://localhost:8080
```

数据库配置在 `.env.local`（已 gitignore）；示例见 `.env.example`。

## 演示账号

管理端顶栏切换：`u-admin` 系统管理员、`u-recruiter` 招聘管理员、`u-approver` 审批人、`u-auditor` 审计员、`u-candidate` 候选人。

## 结构

- `shared/api.interface.ts`：状态机、23 权限点、13 模板码、匹配权重
- `server/database/schema.sql`：24 张表
- `server/scripts/seed.ts`：幂等演示数据
- `server/common/`：MySQL、鉴权、审计、通知、文件、匹配分
- `server/modules/`：招聘配置、投递、面试、Offer、审批、通知、分析、治理
- `client/src/pages/candidate` / `client/src/pages/admin`：双端页面
- `REBUILD_SPEC.md`：接口与页面契约（内部参考）

## 设计基线

后台深墨蓝侧栏 `hsl(215 45% 16%)`、主色 `hsl(214 62% 32%)`、琥珀 `hsl(32 82% 48%)`、12px 圆角；候选人端米白 `#faf7f1`、控件 ≥44px。Token 在 `client/src/tailwind-theme.css`。

## 平台边界

- 无短信：专属链接 + 手机号/邮箱双要素。
- 无病毒扫描：扩展名/MIME/≤20MB 三重校验。
- SMTP 未配置：通知落 `channel_unconfigured`，站内通知照常。
- 登录/退出由平台托管；新增用户 = 平台已有账号 + 应用角色。
- 导出 CSV 由浏览器下载，只记录元信息与 SHA-256。
