import { Module } from '@nestjs/common';
import { PrivacyAdminController } from './privacy.controller';

@Module({ controllers: [PrivacyAdminController] })
export class PrivacyAdminModule {}
