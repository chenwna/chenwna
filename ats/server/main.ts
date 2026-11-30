import './load-env';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';

import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    abortOnError: process.env.NODE_ENV !== 'development',
  });

  const logger = new Logger('Bootstrap');
  app.enableCors({ origin: true, credentials: true });
  app.useStaticAssets(join(process.cwd(), process.env.UPLOAD_DIR || 'uploads'), {
    prefix: '/uploads/',
  });

  if (process.env.AUTH_MODE === 'platform') {
    const { configureApp } = await import('@lark-apaas/fullstack-nestjs-core');
    await configureApp(app, { disableSwagger: true });
  }

  const host = process.env.SERVER_HOST || '0.0.0.0';
  const port = Number(process.env.SERVER_PORT || 3000);
  await app.listen(port, host);
  logger.log(`Server running at http://${host}:${port}`);
  logger.log(`Auth mode: ${process.env.AUTH_MODE === 'platform' ? 'platform' : 'local'}`);
}

bootstrap();
