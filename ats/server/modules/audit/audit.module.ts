import { Module } from '@nestjs/common';
import { AuditAdminController } from './audit.controller';

@Module({ controllers: [AuditAdminController] })
export class AuditAdminModule {}
