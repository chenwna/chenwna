# 库存管理台账系统 · 设计方案

> 版本：1.0.0  
> 技术栈：Vue 3 + Vite + Element Plus / Spring Boot 3.3 + MyBatis-Plus / MySQL 8（沙箱演示使用 H2 MySQL 兼容模式）/ 可插拔对象存储  
> 代码位置：`inventory-ledger/backend`、`inventory-ledger/frontend`

---

## 1. 总体架构说明

### 1.1 部署形态

```
浏览器（PC / 手机 / 平板，响应式）
        │  HTTPS + HttpOnly Cookie(JWT) + X-CSRF-Token
        ▼
Nginx（静态资源 + /api 反向代理，生产环境）
        │
        ├── Vue 3 SPA（Vite 构建产物 dist/）
        └── Spring Boot API（/api/**，SSE /api/notifications/stream）
                    │
                    ├── MySQL 8（生产） / H2 MySQL 模式（演示）
                    ├── 本地对象存储（默认 ./data/uploads，/files/** 静态映射）
                    └── 可插拔 StorageService（预留 OSS / S3 实现）
```

- 前后端分离，RESTful API，统一响应 `{code,message,data}`。
- 所有业务接口均在后端校验身份与权限，前端菜单隐藏与路由守卫只作为体验优化。
- 系统时区统一 `Asia/Shanghai`：JVM 默认时区、Jackson 时区、数据库连接串时区一致。
- 多端同步采用「全局版本号 + 3 秒轮询 + 全量快照」；通知采用 SSE 优先、3 秒轮询兜底。
- 数量内部以主单位 `DECIMAL(18,9)` 计算，API 输出统一四舍五入到 6 位小数；金额 `DECIMAL(12,2)`。

### 1.2 后端分层

| 层 | 说明 |
|---|---|
| Controller | 参数接收、`@PreAuthorize` 角色校验、统一响应 |
| Service | 业务规则、事务、行级锁、FEFO 扣减、日志/通知、版本递增 |
| Mapper | MyBatis-Plus BaseMapper + 少量 `@Select` 行锁/聚合 SQL |
| 基础设施 | Security（JWT/Cookie/CSRF）、同步拦截器、SSE、对象存储、定时任务 |

### 1.3 关键设计原则

1. 所有库存变更在事务内完成，锁顺序固定：单据 → 货物 → 批次（到期日升序）→ 库位库存 → 全局版本。
2. 库存、批次、流水、通知、日志同事务写入；审核失败日志与通知使用独立事务提交，避免随主事务回滚。
3. 全局版本号 `sync_state.version` 与业务写入同事务递增，作为多端一致的锚点。
4. 数量计算使用 `BigDecimal`，禁止 `double`；禁止负库存。
5. 删除为物理删除但受「库存 + 流水 + 状态」三重保护；不做逻辑删除，因为业务要求可追溯且删除受严格限制。

---

## 2. 数据库表结构设计

完整 MySQL 8 DDL 见 `backend/src/main/resources/db/mysql/schema.sql`，演示库 DDL 见 `backend/src/main/resources/db/h2/schema.sql`。

**通用约定**

- 主键：`BIGINT`，MyBatis-Plus 雪花 ID；JSON 中统一序列化为字符串，避免 JS 精度丢失。
- 数量：`DECIMAL(18,9)`（内部 9 位，API 6 位）；金额/单价：`DECIMAL(12,2)`。
- 时间：`DATETIME(3)`；字符集 `utf8mb4`，排序规则 `utf8mb4_unicode_ci`。
- 乐观锁：业务表 `version INT NOT NULL DEFAULT 0`。
- 外键：采用**逻辑外键**（字段 + 索引 + 服务层校验），不建物理 FK，避免批量导入/删除与批次拆分时的级联耦合；关键关联均建索引。
- 审计列：`created_at`、`updated_at`（部分流水/日志表只有 `created_at`）。

### 2.1 部门 `department`

| 字段 | 类型 | 约束/说明 |
|---|---|---|
| id | BIGINT | PK |
| name | VARCHAR(100) | NOT NULL，唯一索引 `uk_department_name` |
| status | VARCHAR(20) | ACTIVE / DISABLED |
| version | INT | 乐观锁 |
| created_at / updated_at | DATETIME(3) | 自动维护 |

### 2.2 用户 `sys_user`

| 字段 | 类型 | 约束/说明 |
|---|---|---|
| id | BIGINT | PK |
| username | VARCHAR(50) | NOT NULL，唯一 `uk_user_username` |
| password_hash | VARCHAR(100) | BCrypt |
| display_name | VARCHAR(100) | 姓名 |
| role | VARCHAR(20) | ADMIN / STAFF，索引 |
| department_id | BIGINT | 逻辑外键 → department.id，索引 |
| status | VARCHAR(20) | ACTIVE / DISABLED |
| failed_attempts | INT | 连续失败次数 |
| locked_until | DATETIME(3) | 锁定截止时间 |
| must_change_password | BOOLEAN | 首次登录改密标记 |
| version / created_at / updated_at | | |

### 2.3 货物 `goods`

| 字段 | 类型 | 约束/说明 |
|---|---|---|
| id | BIGINT | PK |
| sku | VARCHAR(32) | NOT NULL，唯一 `uk_goods_sku`，`^[A-Za-z0-9_-]{2,32}$` |
| barcode | VARCHAR(64) | 唯一 `uk_goods_barcode`（允许多个 NULL） |
| name | VARCHAR(100) | NOT NULL，索引 |
| department_id | BIGINT | NOT NULL，逻辑外键，索引 |
| spec | VARCHAR(200) | 规格，可空 |
| main_unit | VARCHAR(20) | NOT NULL |
| min_unit | VARCHAR(20) | 可空；为空时换算率固定 1 |
| conversion_rate | INT | NOT NULL，1-999999 |
| location | VARCHAR(100) | NOT NULL，默认存放位置 |
| unit_price | DECIMAL(12,2) | NOT NULL，≥ 0 |
| supplier | VARCHAR(100) | NOT NULL |
| inbound_date | DATE | NOT NULL |
| shelf_life_days | INT | NOT NULL，1-36500 |
| status | VARCHAR(20) | IN_STOCK / DISABLED / SCRAPPED，索引 |
| version / created_at / updated_at | | |

### 2.4 货物图片 `goods_image`

id BIGINT PK；goods_id BIGINT（索引）；url VARCHAR(500)；sort INT；created_at DATETIME(3)。数据库只保存 URL，文件在对象存储。

### 2.5 批次 `batch`

| 字段 | 类型 | 约束/说明 |
|---|---|---|
| id | BIGINT | PK |
| goods_id | BIGINT | NOT NULL，逻辑外键 |
| batch_no | VARCHAR(64) | NOT NULL，索引 |
| production_date | DATE | NOT NULL |
| expiry_date | DATE | NOT NULL，必须晚于生产日期 |
| inbound_qty | DECIMAL(18,9) | 入库数量 |
| current_qty | DECIMAL(18,9) | 当前数量，≥ 0 |
| location | VARCHAR(100) | 当前库位 |
| status | VARCHAR(20) | NORMAL / EXPIRING / EXPIRED / SCRAPPED / VOID |
| version / created_at / updated_at | | |
| 索引 | `idx_batch_goods_expiry(goods_id, expiry_date)`、`idx_batch_status_expiry(status, expiry_date)`、`idx_batch_no` |

### 2.6 库位库存 `stock`

id PK；goods_id BIGINT；location VARCHAR(100)；qty DECIMAL(18,9)；version；timestamps。  
唯一约束 `uk_stock_goods_location(goods_id, location)`；索引 `idx_stock_location`。

### 2.7 库存流水 `stock_flow`

id PK；biz_type VARCHAR(20)（INBOUND/OUTBOUND/TRANSFER/STOCKTAKE/SCRAP/ADJUST）；biz_id BIGINT；goods_id BIGINT；goods_name VARCHAR(100)；main_unit VARCHAR(20)；before_qty / after_qty / change_qty DECIMAL(18,9)；batch_no VARCHAR(64)；location VARCHAR(100)；operator_id BIGINT；operator_name VARCHAR(100)；reason VARCHAR(500)；created_at。  
索引：`idx_flow_goods_time(goods_id, created_at)`、`idx_flow_biz(biz_type, biz_id)`、`idx_flow_time(created_at)`。

### 2.8 出库申请 `outbound_request`

id PK；request_no VARCHAR(40) 唯一；goods_id；goods_name；main_qty / min_qty / total_main_qty DECIMAL(18,9)；conversion_rate INT；department_id；requester_id；requester_name；apply_time DATETIME(3)；reason VARCHAR(500)；status VARCHAR(20)（DRAFT/PENDING/REJECTED/APPROVED/CANCELLED）；reject_reason VARCHAR(200)；version；timestamps。  
索引：`idx_ob_goods`、`idx_ob_status_time(status, created_at)`、`idx_ob_requester`。

### 2.9 入库单 `inbound_order`

id PK；order_no VARCHAR(40) 唯一；goods_id；supplier；qty DECIMAL(18,9)；main_unit；location；production_date；expiry_date；batch_no；unit_price DECIMAL(12,2)；reason；operator_id；operator_name；created_at。索引 `idx_in_goods_time`。

### 2.10 调拨单 `transfer_order`

id PK；order_no 唯一；goods_id；from_location；to_location；qty DECIMAL(18,9)；reason；operator_id；operator_name；created_at。索引 `idx_tr_goods_time`。

### 2.11 盘点单 `stocktake_order`

id PK；order_no 唯一；scope_type（GOODS/LOCATION/BATCH）；scope_value；goods_id；location；batch_no；book_qty / actual_qty / diff_qty DECIMAL(18,9)；reason VARCHAR(200)；operator_id；operator_name；created_at。索引 `idx_st_goods_time`。

### 2.12 操作日志 `operation_log`

id PK；operator_id；operator_name；role；action_type VARCHAR(50)；module VARCHAR(50)；content VARCHAR(1000)；before_summary VARCHAR(1000)；after_summary VARCHAR(1000)；ip VARCHAR(64)；created_at。索引 `idx_log_time`、`idx_log_operator`、`idx_log_module`。

### 2.13 通知 `notification`

id PK；recipient_id；type VARCHAR(40)；title VARCHAR(200)；content VARCHAR(1000)；biz_type VARCHAR(40)；biz_id；read_at DATETIME(3)；created_at。索引 `idx_notif_recipient_read(recipient_id, read_at)`、`idx_notif_time`。

### 2.14 系统设置 `sys_setting`

setting_key VARCHAR(64) PK；setting_value VARCHAR(500)；updated_at。内置 `expiring_days`（默认 30）、`system_name`、`sync_poll_seconds`（默认 3）。

### 2.15 同步版本 `sync_state`

id TINYINT PK（固定 1）；version BIGINT；updated_at。单行记录，业务写入同事务递增。

### 2.16 同步日志 `sync_log`

id PK；client_id；base_version；server_version；action；result（SUCCESS/CONFLICT/REJECTED）；detail VARCHAR(1000)；created_at。索引 `idx_synclog_time`。

---

## 3. 角色权限矩阵与接口权限控制

### 3.1 权限矩阵

| 功能 | ADMIN | STAFF |
|---|---|---|
| 登录 / 个人中心 / 修改密码 | ✅ | ✅ |
| 工作台 / 报表中心 | ✅ | ❌ 403 |
| 货物台账查询 | ✅ | ✅（只读，用于创建申请） |
| 货物新增/编辑/删除/批量删除/导入/导出/图片上传 | ✅ | ❌ 403 |
| 部门查询 | ✅ | ✅（只读） |
| 部门新增/编辑/删除 | ✅ | ❌ 403 |
| 用户管理 / 重置密码 | ✅ | ❌ 403 |
| 入库 / 调拨 / 盘点 | ✅ | ❌ 403 |
| 批次管理 / 报废 / 作废 | ✅ | ❌ 403 |
| 出库申请：创建 / 修改 / 撤回 / 取消 | ✅ | ✅（仅本人） |
| 出库申请：查看 | ✅ 全部 | ✅ 仅本人 |
| 出库审核通过 / 驳回 / 待审核列表 | ✅ | ❌ 403 |
| 库存流水 / 操作日志 / 系统设置 | ✅ | ❌ 403 |
| 通知中心 | ✅ 本人 | ✅ 本人 |
| 同步 version / snapshot | ✅ 全量 | ✅ 按本人裁剪待办 |
| 同步快照上传 | ✅ | ❌ 403 |

### 3.2 实现方式

1. **过滤器层**：`JwtAuthFilter` 解析 HttpOnly Cookie `INV_TOKEN` 或 `Authorization: Bearer`，构建 `UserPrincipal` 与 `ROLE_ADMIN/ROLE_STAFF`。
2. **URL 层**：`SecurityConfig` 要求 `/api/**`（除登录）必须认证；静态 `/files/**` 公开。
3. **方法层**：管理端 Controller 标注 `@PreAuthorize("hasRole('ADMIN')")`；员工端接口在 Service 内做资源归属校验（`requesterId == currentUserId`）。
4. **数据层**：列表接口对 STAFF 强制追加 `requester_id = 当前用户` 条件，不能通过传参越权。
5. **失败响应**：401/403 均返回统一 JSON；403 同时写 `operation_log`（`PERMISSION_DENIED`）。
6. **前端**：菜单按角色渲染、路由 `meta.roles` 守卫，仅用于体验；真正鉴权在后端。

### 3.3 认证细节

- BCrypt(10) 存储密码；演示账号 `admin/123456`、`staff/123456`。
- JWT HS256，默认 12 小时；密钥通过 `JWT_SECRET` 环境变量覆盖（≥32 字节）。
- 连续失败 5 次锁定 15 分钟；失败计数与锁定时间通过 `REQUIRES_NEW` 独立事务提交，避免登录异常导致回滚。
- Cookie：`HttpOnly; SameSite=Lax; Path=/`；生产可开启 `Secure`（`app.cookie.secure=true`）。
- CSRF：双提交模式。Cookie 认证的写请求必须携带 `X-CSRF-Token`，与 JWT 中的随机值一致；Bearer 请求免 CSRF（供脚本/移动端）。

---

## 4. 核心数据模型关系

```
department 1 ── n goods 1 ── n goods_image
                    │
                    ├── 1 ── n batch（按 goods+库位+到期拆分）
                    ├── 1 ── n stock（按 goods+库位汇总）
                    ├── 1 ── n stock_flow（所有库存变更）
                    ├── 1 ── n inbound_order
                    ├── 1 ── n transfer_order
                    ├── 1 ── n stocktake_order
                    └── 1 ── n outbound_request ── n stock_flow(biz_id)

sys_user 1 ── n outbound_request（requester）
sys_user 1 ── n notification（recipient）
sys_user 1 ── n operation_log（operator）
```

**一致性强约束**

- `SUM(stock.qty WHERE goods_id=X)` = `SUM(batch.current_qty WHERE goods_id=X)`（含过期批次）。
- 可用库存 = `SUM(batch.current_qty WHERE expiry_date > 今天 AND status NOT IN ('EXPIRED','SCRAPPED','VOID'))`。
- 出库、报废、盘亏均禁止使任一 `stock.qty` 或 `batch.current_qty` 为负。
- 调拨只改变库位分布，货物总库存不变。
- 流水 `before_qty/after_qty` 为货物总库存（跨库位汇总），`change_qty` 为本次变化。

**状态机**

- 出库申请：`DRAFT → PENDING → APPROVED / REJECTED`；`PENDING → DRAFT`（撤回）；`DRAFT/PENDING/REJECTED → CANCELLED`；`APPROVED` 不可取消/修改。
- 批次：`NORMAL → EXPIRING → EXPIRED`；`EXPIRING/EXPIRED → SCRAPPED`；`current_qty=0 → VOID`。
- 货物：`IN_STOCK ↔ DISABLED`；`DISABLED ↔ SCRAPPED`；仅 `DISABLED` 且无库存、无流水可删除。

---

## 5. 最小单位换算算法与精度处理

### 5.1 折算

```
总主单位数量 = 主单位数量 + 最小单位数量 ÷ 换算率
```

- `BigDecimal`，内部 `scale=9`，`HALF_UP`；API 输出 `scale=6`。
- 校验：主/最小数量均 ≥ 0；总量 > 0；换算率 1-999999；未配置最小单位时换算率固定 1。
- 示例：`0 + 10/24 = 0.416666667 → API 0.416667`；`47 + 14/24 = 47.583333333 → API 47.583333`。

### 5.2 智能展示

```
main = floor(qty)
min  = round((qty - main) × rate)
若 min ≥ rate：main += 1，min = 0
```

- `main=0` 显示 `min 最小单位`；`min=0` 显示 `main 主单位`；两者都有显示 `main 主单位 min 最小单位`。
- 未配置最小单位或 rate=1：直接显示主单位数量（去掉尾随 0）。
- 示例：`0.416667 → 10 包`；`1.416667 → 1 箱 10 包`；`47.583333 → 47 箱 14 包`；`1.666667 → 1 箱 16 包`。
- 进位：`23.999999 包 ≈ 0.99999996 箱` → 四舍五入到 24 包 → 进位显示 `1 箱`。

### 5.3 精度取舍说明

若严格按 6 位小数存储每一步（`50/24=2.083333`，再减 `10/24=0.416667`），会得到 `1.666666`，与验收要求 `1.666667` 不一致。因此：

- 数据库与内部运算使用 **9 位小数**（`DECIMAL(18,9)`），避免累计舍入误差；
- API 与界面统一四舍五入到 **6 位小数**；
- 流水、批次、库存均按同一规则输出，保证验收示例一致。

### 5.4 库存不足差额

- 差额 = 申请总量 − 可用库存。
- 若差额为整数主单位且存在最小单位：`缺少 1 箱，即 24 包`。
- 若含小数：`缺少 1 箱 14 包`。
- 审核失败返回 HTTP 422，message 为上述文案；库存不变化，不写成功流水，写 `APPROVE_FAIL` 日志与 `STOCK_INSUFFICIENT` 通知。

---

## 6. 核心业务流程

### 6.1 出库审核（事务 + 行锁 + FEFO）

1. `SELECT * FROM outbound_request WHERE id=? FOR UPDATE` 锁定申请。
2. 校验状态为 `PENDING`；锁定货物并校验 `goods.status = IN_STOCK`。
3. `SELECT * FROM batch WHERE goods_id=? AND current_qty>0 AND expiry_date>今天 AND status NOT IN ('EXPIRED','SCRAPPED','VOID') ORDER BY expiry_date ASC, id ASC FOR UPDATE`。
4. 汇总可用量；不足则计算差额 → 独立事务写失败日志/通知 → 返回 422。
5. 逐批次扣减 `batch.current_qty`，按批次库位扣减 `stock.qty`，每批次写一条 `OUTBOUND` 流水（操作前/后为货物总库存）。
6. 申请状态置 `APPROVED`；递增 `sync_state.version`；写操作日志；通知申请人（afterCommit 推送 SSE）。
7. 任一步失败整体回滚，库存、批次、流水、申请状态保持一致。

### 6.2 入库

- 校验数量 > 0、到期日 > 生产日、批次号必填、库位有效。
- 新增 `inbound_order` → 新增 `batch` → 增加 `stock` → 写入库流水 → 日志 → 递增版本。
- 到期日距今天 ≤ 阈值（默认 30 天）标记 `EXPIRING` 并通知管理员；≤0 标记 `EXPIRED`。
- 支持期初建账：以 `reason=期初建账` 入库。

### 6.3 调拨

- 原库位 ≠ 目标库位；锁定货物与原库位库存，校验数量。
- 按 FEFO 从原库位批次拆分：原批次减量，目标库位同批次号/生产/到期批次增量（不存在则新建）。
- 原库位库存减、目标库位库存增，总量不变；写 `TRANSFER` 流水（`change_qty=0`，原因中记录方向与数量）。

### 6.4 盘点

- 范围：GOODS / LOCATION / BATCH；实盘 ≥ 0；原因 1-200 字。
- 账面数量：货物总库存 / 指定库位库存 / 指定批次库存。
- 差异 = 实盘 − 账面；差异为 0 只记录盘点单，不调库存。
- 盘亏：按 FEFO 扣减对应批次与库位库存；盘盈：增加到最早到期批次，无批次时创建 `ADJ-<盘点单号>` 批次。
- 写 `STOCKTAKE` 流水，通知管理员盘点差异。

### 6.5 临期与过期

- 阈值 `expiring_days` 可配置 0-3650，默认 30。
- 每日 01:00 定时任务刷新状态：`0 < 剩余天数 ≤ 阈值` → EXPIRING；`≤ 0` → EXPIRED。
- 工作台、批次列表、通知中心展示预警；过期批次禁止出库（提交与审核双重拦截）。
- 管理员可对临期/过期批次执行报废；零库存批次可作废。

### 6.6 批量删除保护

- 物理删除前依次校验：库存 > 0 拒绝；历史流水 > 0 拒绝；状态非 `DISABLED` 拒绝。
- 批量删除逐条校验并返回成功/失败明细；成功的货物写删除日志。
- 前端二次确认；后端独立校验，不依赖前端。

---

## 7. 多设备同步机制

### 7.1 全局版本

- `sync_state(1, version)` 单行；货物、部门、库存、批次、出库申请、设置变更在**同一事务**内 `version+1`。
- `GET /api/sync/version` 仅返回 `{"version":"v123"}`，响应体 < 60 字节，3 秒轮询。

### 7.2 全量快照

`GET /api/sync/snapshot?baseVersion=v123` 返回：

```json
{
  "version": "v123",
  "serverTime": "2026-11-30 13:00:00",
  "departments": [...],
  "goods": [{ "id": "...", "sku": "...", "displayQty": "47 箱 14 包", "...": "..." }],
  "stockSummary": [{ "goodsId": "...", "totalQty": 47.583333, "locations": [{"location": "A-01", "qty": 47.583333}] }],
  "batches": [{ "batchNo": "...", "expiryDate": "2027-06-30", "daysLeft": 212, "currentQty": 2.083333 }],
  "pendingTasks": [{ "requestNo": "...", "goodsName": "...", "status": "PENDING" }],
  "unreadCount": 3
}
```

- 管理员：待办为全部 PENDING；员工：仅本人 PENDING。
- 快照用于客户端重建缓存，不在服务端保存副本。

### 7.3 乐观锁与冲突

- 所有业务写接口必须携带 `X-Base-Version: vN`；`SyncVersionInterceptor` 在进入 Controller 前比较全局版本，不一致直接 409：

```json
{
  "code": 409,
  "message": "数据版本冲突，请刷新后重试",
  "data": { "serverVersion": "v124", "serverTime": "2026-11-30 13:00:03" }
}
```

- 单实体更新额外校验 `version`（MyBatis-Plus `@Version`）；不一致返回 409，`data.latest` 携带最新实体。
- 前端 Axios 包装：收到 409 自动拉取最新快照，更新 `X-Base-Version` 与实体 `version`，按 300/600/1200ms 退避重试，最多 3 次；仍失败提示「数据已冲突，请刷新后重试」。
- 成功响应头 `X-Server-Version` 回传新版本，客户端立即更新，避免下一次写操作误冲突。

### 7.4 快照上传与防误删

`POST /api/sync/snapshot`（仅 ADMIN）：

1. `baseVersion` 必须等于服务端版本，否则 409。
2. 若上传货物列表为空而服务端已有货物 → 409「空货物快照不能覆盖服务端已有货物数据」。
3. 逐条检查 `updatedAt`：早于服务端当前 `updatedAt` → 409「旧数据不能覆盖服务端新数据」，返回 `latest`。
4. 校验通过后在事务内更新货物/部门字段，递增版本。
5. 冲突/成功均写 `sync_log`（独立事务）。

### 7.5 一致性

- 同步成功后客户端版本更新为服务端版本；失败不回写本地缓存到服务端。
- 冲突日志包含 `clientId`、`baseVersion`、`serverVersion`、结果与原因。
- 通知不参与快照版本递增，避免高频通知导致全量快照抖动；通知通过 SSE/轮询单独同步。

---

## 8. 前端页面清单与路由设计

| 路由 | 页面 | 角色 | 主要功能 |
|---|---|---|---|
| `/login` | 登录 | 公共 | 用户名密码、演示账号快捷填充、锁定提示 |
| `/dashboard` | 工作台 | ADMIN | 6 张指标卡、14 天趋势、临期批次、最近流水、5 秒刷新 |
| `/goods` | 货物台账 | ADMIN | 搜索/筛选、图片、双单位展示、导入/导出、批量删除 |
| `/goods/new` | 新增货物 | ADMIN | 全字段表单、单位换算预览、图片上传 |
| `/goods/:id` | 货物详情 | ADMIN | 基本信息、库位库存、批次、最近流水 |
| `/goods/:id/edit` | 编辑货物 | ADMIN | 修改、主单位变更确认、图片管理 |
| `/inbound` | 入库管理 | ADMIN | 入库单列表、新增入库（批次、生产/到期日） |
| `/outbound` | 出库管理 | ADMIN | 全部申请、详情、审核通过/驳回 |
| `/outbound?status=PENDING` | 出库审核 | ADMIN | 待审核列表与审核弹窗 |
| `/transfers` | 库存调拨 | ADMIN | 调拨单列表、新建调拨 |
| `/stocktakes` | 库存盘点 | ADMIN | 盘点单列表、按货物/库位/批次盘点 |
| `/batches` | 批次管理 | ADMIN | 临期/过期筛选、报废、作废 |
| `/flows` | 库存流水 | ADMIN | 货物/类型/时间筛选 |
| `/reports` | 报表中心 | ADMIN | 入库/出库/调拨/盘点/库存价值/部门领用/周转、图表、Excel |
| `/departments` | 部门管理 | ADMIN | 增删改、启停 |
| `/users` | 用户管理 | ADMIN | 新增/编辑、重置密码 |
| `/logs` | 操作日志 | ADMIN | 关键词/模块/动作/时间筛选 |
| `/settings` | 系统设置 | ADMIN | 临期阈值、系统名称、同步间隔 |
| `/my-requests` | 我的出库申请 | STAFF | 本人申请、提交/撤回/取消/详情 |
| `/my-requests/new` | 新建申请 | STAFF | 双单位输入、实时折算与智能展示、可用库存校验 |
| `/my-requests/:id` | 编辑申请 | STAFF | 仅草稿可编辑 |
| `/notifications` | 通知中心 | 全部 | 未读筛选、已读、全部已读 |
| `/profile` | 个人中心 | 全部 | 账号信息、修改密码 |

**响应式**

- ≥1100px：固定侧边栏 + 四列统计卡；768-1100px：两列统计卡；<768px：侧边栏折叠为 Drawer、统计卡两列、表格横向滚动、表单纵向堆叠、弹窗近全屏。
- 所有页面共用 Element Plus 主题变量（主色 `#0f766e`），登录页独立深色渐变。

---

## 9. REST API 清单与示例

统一响应：`{ "code": 0, "message": "success", "data": ... }`；错误码：400/401/403/404/409/422/500。

### 9.1 认证

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/auth/login` | 登录，返回用户与 csrfToken，并设置 Cookie |
| POST | `/api/auth/logout` | 退出，清除 Cookie |
| GET | `/api/auth/me` | 当前用户 |
| POST | `/api/auth/change-password` | 修改本人密码 |

登录请求/响应：

```http
POST /api/auth/login
Content-Type: application/json

{"username":"admin","password":"123456"}
```

```json
{
  "code": 0,
  "message": "success",
  "data": {
    "user": {"id":"2001","username":"admin","displayName":"系统管理员","role":"ADMIN",
             "departmentId":"1002","departmentName":"仓储部","mustChangePassword":false},
    "csrfToken": "8cfc20ab-2a94-47b5-85ec-febec5a46a4d"
  }
}
```

### 9.2 部门 / 用户

`GET/POST /api/departments`、`PATCH/DELETE /api/departments/{id}`；`GET/POST /api/users`、`PATCH /api/users/{id}`、`POST /api/users/{id}/reset-password`。

### 9.3 货物

`GET /api/goods?keyword=&departmentId=&status=&page=1&size=10`；`POST /api/goods`；`GET/PATCH/DELETE /api/goods/{id}`；`POST /api/goods/batch-delete`；`POST /api/goods/import`（multipart）；`POST /api/goods/export`（xlsx）；`POST /api/files/upload`（multipart，≤5MB）。

创建请求：

```json
{
  "sku": "PAPER-002", "barcode": "6901234567899", "name": "A4复印纸 80g",
  "departmentId": "1001", "spec": "500张/包", "mainUnit": "箱", "minUnit": "包",
  "conversionRate": 24, "location": "A-01", "unitPrice": 120.00,
  "supplier": "晨光文具", "inboundDate": "2026-01-10", "shelfLifeDays": 365,
  "status": "IN_STOCK", "images": ["/files/2026/11/xxx.png"]
}
```

### 9.4 出库申请与审核

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/outbound-requests` | 管理员全部 / 员工本人；支持 status/keyword |
| POST | `/api/outbound-requests` | 创建草稿 |
| GET/PATCH | `/api/outbound-requests/{id}` | 详情 / 修改（仅草稿，本人或管理员） |
| POST | `/{id}/submit` | 提交待审核 |
| POST | `/{id}/withdraw` | 撤回为草稿（仅 PENDING） |
| POST | `/{id}/cancel` | 取消（非 APPROVED） |
| GET | `/api/outbound-requests/pending` | 待审核（ADMIN） |
| POST | `/{id}/approve` | 审核通过（ADMIN，FEFO） |
| POST | `/{id}/reject` | 驳回（ADMIN，原因 1-200 字） |

创建：

```json
{"goodsId":"3001","mainQty":0,"minQty":10,"departmentId":"1001","reason":"部门领用"}
```

审核通过：

```http
POST /api/outbound-requests/2127264097275228161/approve
X-Base-Version: v12
X-CSRF-Token: ...
```

库存不足（HTTP 422）：

```json
{"code":422,"message":"库存不足，缺少 1 箱，即 24 盒","data":null}
```

版本冲突（HTTP 409）：

```json
{"code":409,"message":"数据版本冲突，请刷新后重试",
 "data":{"serverVersion":"v13","serverTime":"2026-11-30 13:00:03"}}
```

### 9.5 入库 / 调拨 / 盘点 / 批次 / 流水

`GET/POST /api/inbound-orders`；`GET/POST /api/transfers`；`GET/POST /api/stocktakes`；`GET /api/batches`、`GET /api/batches/expiring`、`PATCH /api/batches/{id}`（SCRAP/VOID）；`GET /api/stock-flows`。

### 9.6 报表

`GET /api/reports/summary|inbound|outbound|transfer|stocktake|stock-value|department-usage|turnover`。  
参数：`start`、`end`（默认最近 30 天，最大 5 年）、`dimension=day|month|year`、`departmentId`、`goodsId`、`location`、`supplier`、`format=xlsx`、`groupBy=department|goods`。

```json
{
  "code": 0, "message": "success",
  "data": {
    "type": "OUTBOUND", "dimension": "day", "start": "2026-11-01", "end": "2026-11-30",
    "rows": [{"period":"2026-11-30","count":3,"qty":1.25,"amount":300.00}],
    "totals": {"count":3,"qty":1.25,"amount":300.00}
  }
}
```

### 9.7 日志 / 通知 / 设置

`GET /api/logs`；`GET /api/notifications`、`GET /api/notifications/{id}`、`PATCH /api/notifications/{id}/read`、`POST /api/notifications/read-all`、`GET /api/notifications/stream`（SSE）；`GET/PATCH /api/settings`。

### 9.8 同步

`GET /api/sync/version`、`GET /api/sync/snapshot?baseVersion=vN`、`POST /api/sync/snapshot`（ADMIN）。

---

## 10. 操作日志与通知设计

### 10.1 操作日志

- 写入方式：业务 Service 内显式调用 `OperationLogService.record(...)`，与业务事务同提交；审核失败、登录失败、权限拒绝、同步冲突使用独立事务，确保不被回滚。
- 覆盖：登录成功/失败/锁定、退出、改密；货物增删改/导入/导出；部门/用户/设置变更；出库创建/修改/提交/撤回/取消/审核通过/驳回/失败；入库、调拨、盘点、批次报废/作废；权限拒绝（`PERMISSION_DENIED`）。
- 字段：操作人、角色、动作、模块、内容、前后摘要、IP、时间；列表支持关键词/模块/动作/时间筛选，仅管理员可见。
- 日志内容做长度截断（1000 字），不记录密码、Token。

### 10.2 通知

| 类型 | 触发 | 接收人 |
|---|---|---|
| OUTBOUND_SUBMITTED | 员工提交申请 | 全部启用的管理员 |
| OUTBOUND_APPROVED | 审核通过 | 申请人 |
| OUTBOUND_REJECTED | 审核驳回 | 申请人 |
| STOCK_INSUFFICIENT | 审核时库存不足 | 申请人 + 管理员 |
| BATCH_EXPIRING | 入库即临期 / 每日任务 | 管理员 |
| BATCH_EXPIRED | 每日任务 | 管理员 |
| STOCKTAKE_DIFF | 盘点差异 ≠ 0 | 管理员 |

- 通知落库 + `SseEmitter` 推送（事务提交后 afterCommit）；SSE 不可用时前端每 3 秒轮询未读数。
- 未读数通过 `/api/notifications/unread-count` 获取；支持单条已读、全部已读。
- 通知不参与同步版本递增，避免高频写导致全量快照抖动。

---

## 11. 安全、异常处理和边界条件

### 11.1 安全措施

| 面向 | 措施 |
|---|---|
| 认证 | BCrypt、JWT、HttpOnly Cookie、失败锁定、Token 12h 过期 |
| 授权 | 后端 URL + 方法级注解 + 资源归属校验；员工列表强制本人过滤 |
| CSRF | 双提交 Token；Cookie `SameSite=Lax`；仅 JSON 接口 |
| SQL 注入 | MyBatis 参数绑定；禁止拼接用户输入 |
| XSS | 前端不使用 `v-html`；Vue 默认转义；图片 URL 仅允许 `/files/`、`http(s)://` |
| 文件上传 | 扩展名 + 魔数校验；≤5MB；UUID 文件名；路径规范化并校验根目录 |
| 路径穿越 | `/files/**` 由 Spring 资源处理器规范化；上传路径必须位于存储根目录 |
| 敏感信息 | 不返回 password_hash；日志不记录密码/Token；错误信息不暴露堆栈 |
| 安全响应头 | `X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff` |
| 越权 | 员工只能操作本人申请；管理员接口 403 并写日志 |
| 数据一致性 | 事务、行锁、乐观锁、全局版本、禁止负库存 |

### 11.2 异常与错误码

| HTTP | 场景 | 示例 |
|---|---|---|
| 400 | 参数格式/校验失败 | 数量为 0、驳回原因超长 |
| 401 | 未登录/密码错误/Token 过期 | 用户名或密码错误 |
| 403 | 角色不足/越权 | 员工访问报表 |
| 404 | 资源不存在 | 货物/批次/申请不存在 |
| 409 | 版本冲突/数据冲突 | 旧 baseVersion、旧 updatedAt、空快照 |
| 422 | 业务校验失败 | 库存不足、仅过期批次、禁止删除、部门被引用 |
| 423 | 账号锁定 | 连续失败 5 次 |
| 500 | 服务端异常 | 未预期错误（日志记录） |

### 11.3 边界条件

- 数量精度：6 位小数展示，内部 9 位；最小单位进位；空/0/负数拒绝。
- 主单位修改：已有库存时必须 `confirmUnitChange=true`；历史库存不强制换算，后续按新单位。
- 过期批次：提交与审核双重拦截；审核时若可用库存为 0 但有物理库存，提示「仅有已过期批次」。
- 删除：库存/流水/状态三重保护；批量删除逐条返回失败原因。
- 部门删除：被货物或用户引用时禁止，提示改为停用。
- 报表：时间范围默认 30 天，最长 5 年；一次性最多查询 5000 行导出。
- Excel：单次最多 5000 行；失败行独立事务，不污染成功行。
- 同步：通知不触发快照版本；冲突不覆盖服务端数据；上传空快照被拒绝。

---

## 12. 验收测试用例

自动化脚本：`scripts/acceptance_test.py`（50 项断言，覆盖 14 个场景）。运行结果见 `docs/acceptance.md`。

| # | 场景 | 关键断言 |
|---|---|---|
| 1 | 登录与权限 | admin/staff 登录成功；staff 访问报表/审核 403 |
| 2 | 最小单位换算 | 0箱10包→0.416667、展示「10 包」；47箱14包→47.583333、展示「47 箱 14 包」 |
| 3 | 审核通过 | 50 包→40 包（1.666667）；流水前后库存、日志、通知齐全 |
| 4 | 审核驳回 | 库存不变；状态 REJECTED；驳回原因与通知 |
| 5 | 库存不足 | 5 箱申请 6 箱 → 422「缺少 1 箱，即 24 盒」；库存不变、无成功流水、失败日志 |
| 6 | FEFO | 优先扣减到期更早批次，晚到期批次不变 |
| 7 | 过期批次 | 仅有过期批次时提交被拒；库存不变 |
| 8 | 入库 | 库存增加、批次出现、流水含前后库存 |
| 9 | 调拨 | A-03 10→7、B-02 0→3，总量不变，调拨流水 |
| 10 | 盘点 | 10→9，差异 -1，盘点流水 |
| 11 | 批量删除保护 | 有流水拒删；无库存无流水且停用可删；批量返回失败明细 |
| 12 | 同步冲突 | 旧 baseVersion → 409，含 serverVersion |
| 13 | 防旧数据回退 | updatedAt 早于服务端 → 409「旧数据」 |
| 14 | 空快照保护 | 空货物快照 → 409「空货物快照」 |

附加：同步 version 轻量（<60 字节）、快照结构完整、连续失败 5 次锁定 15 分钟。
