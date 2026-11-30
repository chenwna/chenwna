/**
 * 飞书台账通 — 后端主入口 (Express Server)
 * 分层结构：
 * - server/data/*      : 数据层（SQLite 持久化 + PostgreSQL 妙搭迁移规范）
 * - server/auth/*      : 权限层（飞书免登鉴权 + RBAC + 记录级策略）
 * - server/feishu/*    : 飞书能力层（OAuth 用户解析 + Card 2.0 互动卡片通知）
 * - server/services/*  : 业务层（校验、状态机、变更历史、Excel 导出、看板统计）
 * - server/routes/*    : 接口层（RESTful API）
 */
const express = require('express');
const cors = require('cors');
const path = require('node:path');
const fs = require('node:fs');
const { seedIfEmpty, DB_PATH } = require('./data/database');
const { detectSandboxFeishuIdentity } = require('./feishu/feishuClient');
const { apiRouter, UPLOAD_DIR } = require('./routes/api');
const { BizError } = require('./services/ledgerService');

const PORT = Number(process.env.PORT || 3001);

async function createApp() {
  const realUser = await detectSandboxFeishuIdentity();
  seedIfEmpty(realUser);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '5mb' }));
  app.use('/uploads', express.static(UPLOAD_DIR));

  app.use('/api', apiRouter);

  // 生产模式托管前端构建产物
  const distDir = path.join(__dirname, '../dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // 统一异常处理中间件
  app.use((err, _req, res, _next) => {
    if (err instanceof BizError) {
      return res.status(err.statusCode).json({
        ok: false,
        code: err.code,
        message: err.message,
      });
    }
    console.error('[Server Error]', err);
    return res.status(500).json({
      ok: false,
      code: 'INTERNAL_SERVER_ERROR',
      message: err.message || '服务器内部错误',
    });
  });

  return app;
}

if (require.main === module) {
  createApp().then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`[飞书台账通] 服务已启动: http://localhost:${PORT} (数据库: ${DB_PATH})`);
    });
  });
}

module.exports = { createApp };
