import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { api } from './interface/routes';
import { errorHandler } from './interface/middleware/error';

export function createApp() {
  const app = express();

  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.use(
    (req, res, next) => {
      const requestId =
        req.header('x-request-id') ?? `req_${Date.now().toString(36)}`;
      res.setHeader('x-request-id', requestId);
      next();
    },
  );

  app.use('/api', api);

  app.use('/api', (_req, res) => {
    res.status(404).json({ code: 40401, message: '接口不存在' });
  });

  const webDist = path.resolve(process.cwd(), '../web/dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
