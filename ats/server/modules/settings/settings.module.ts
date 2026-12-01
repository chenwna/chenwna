import { Module } from '@nestjs/common';
import { SettingsAdminController } from './settings.controller';

@Module({ controllers: [SettingsAdminController] })
export class SettingsAdminModule {}
