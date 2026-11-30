# 库存管理台账系统

面向多端浏览器的库存台账系统：货物与部门、批次与临期、入库/出库申请与审核（FEFO）、调拨、盘点、库存流水、报表、通知、操作日志、RBAC 与多设备同步。

## 技术栈

| 层 | 技术 |
|---|---|
| 前端 | Vue 3.5、Vite 6、Element Plus 2.9、Pinia、Vue Router、Axios、ECharts |
| 后端 | Spring Boot 3.3.5、Spring Security、JWT、MyBatis-Plus 3.5.9、Apache POI |
| 数据库 | MySQL 8（生产）/ H2 MySQL 兼容模式（演示） |
| 存储 | 本地对象存储（默认），`StorageService` 可插拔 OSS/S3 |
| 实时 | SSE 通知 + 3 秒同步轮询 |

## 目录结构

```
inventory-ledger/
├── backend/                  Spring Boot API
│   ├── src/main/java/com/inventory/
│   │   ├── auth/ security/  登录、JWT、CSRF、锁定
│   │   ├── goods/ stock/ batch/ inbound/ outbound/ transfer/ stocktake/
│   │   ├── notification/ log/ report/ setting/ sync/ job/
│   │   └── config/ common/
│   └── src/main/resources/
│       ├── db/mysql/         MySQL 8 建表与种子
│       ├── db/h2/            H2 演示建表与种子
│       └── application*.yml
├── frontend/                 Vue 3 SPA
│   └── src/{views,stores,api,router,utils}
├── docs/
│   ├── design.md             12 章设计方案
│   └── acceptance.md         验收报告
├── scripts/acceptance_test.py 14 场景 / 50 项断言
└── docker-compose.yml        MySQL 8
```

## 快速启动（演示）

前置：JDK 17、Maven 3.9、Node 18+。

```bash
# 后端（默认 dev profile，H2 文件库 ./backend/data/inventory，端口 8080）
cd backend
mvn spring-boot:run

# 前端（另开终端，端口 5173）
cd frontend
npm install
npm run dev
```

打开 http://localhost:5173

| 账号 | 密码 | 角色 |
|---|---|---|
| admin | 123456 | 管理员：全部功能 |
| staff | 123456 | 普通员工：出库申请、通知、个人中心 |

## MySQL 8 部署

```bash
docker compose up -d          # 启动 MySQL，自动执行 db/mysql/schema.sql + data.sql
cd backend
MYSQL_HOST=127.0.0.1 MYSQL_PORT=3306 MYSQL_DB=inventory_ledger \
MYSQL_USER=inventory MYSQL_PASSWORD=inventory_pass \
JWT_SECRET='请替换为至少32字节的随机密钥' \
mvn spring-boot:run -Dspring-boot.run.profiles=mysql
```

> 生产环境请务必通过 `JWT_SECRET` 覆盖默认密钥，并通过网关启用 HTTPS（`app.cookie.secure=true`）。

## 验收

```bash
cd backend && mvn -DskipTests package

# 全新内存库启动，保证断言可重复
java -jar target/inventory-ledger-1.0.0.jar \
  '--spring.datasource.url=jdbc:h2:mem:accept;MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE;DB_CLOSE_DELAY=-1'

# 另开终端
BASE_URL=http://127.0.0.1:8080 python3 scripts/acceptance_test.py
```

结果：**50 项断言全部通过**，详见 [docs/acceptance.md](docs/acceptance.md)。

## 关键规则速览

- 库存以主单位存储，内部 9 位小数、API 6 位小数；`0 箱 + 10 包`（×24）→ `0.416667 箱`，展示「10 包」；`47 箱 14 包` → 「47 箱 14 包」。
- 出库审核使用事务 + `FOR UPDATE` + FEFO（先扣最早到期批次）；库存不足返回 422 与差额文案。
- 过期批次禁止出库；临期阈值默认 30 天，可配置 0-3650。
- 有库存或历史流水的货物禁止删除，仅停用后可删。
- 所有业务写接口要求 `X-Base-Version`；冲突返回 409，并附服务端版本；客户端自动刷新 + 3 次退避重试。
- 员工接口后端强制鉴权与本人数据过滤，越权返回 403 并写日志。

## 文档

- [12 章设计方案](docs/design.md)
- [验收报告](docs/acceptance.md)

## 限制

1. 妙搭（lark-apps）发布未执行：当前飞书 Token 缺少 `spark:app:read/write`，且交互授权在该环境不可用。本仓库以独立全栈方式交付。
2. 沙箱验收使用 H2 MySQL 兼容模式；生产 MySQL 8 请重跑验收脚本。
3. 站内通知仅 SSE + 轮询，未接邮件/短信。
