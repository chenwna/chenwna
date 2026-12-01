import { Module } from '@nestjs/common';
import { NotificationsAdminController } from './notifications.controller';

@Module({ controllers: [NotificationsAdminController] })
export class NotificationsAdminModule {}
