import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { PlatformModule } from '@lark-apaas/fullstack-nestjs-core';

import { CommonModule } from './common/common.module';
import { IdentityMiddleware } from './common/auth/identity.middleware';
import { PermissionsGuard } from './common/auth/permissions.guard';
import { GlobalExceptionFilter } from './common/filters/exception.filter';

import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { PublicModule } from './modules/public/public.module';
import { CompaniesModule } from './modules/companies/companies.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { SkillsModule } from './modules/skills/skills.module';
import { LinksModule } from './modules/links/links.module';
import { ApplicationsModule } from './modules/applications/applications.module';
import { InterviewsModule } from './modules/interviews/interviews.module';
import { OffersModule } from './modules/offers/offers.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { NotificationsAdminModule } from './modules/notifications/notifications.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { UsersModule } from './modules/users/users.module';
import { RolesModule } from './modules/roles/roles.module';
import { AuditAdminModule } from './modules/audit/audit.module';
import { PrivacyAdminModule } from './modules/privacy/privacy.module';
import { SettingsAdminModule } from './modules/settings/settings.module';
import { ViewModule } from './modules/view/view.module';

const platformModules = process.env.AUTH_MODE === 'platform' ? [PlatformModule.forRoot()] : [];

@Module({
  imports: [
    ...platformModules,
    CommonModule,
    AuthModule,
    HealthModule,
    PublicModule,
    CompaniesModule,
    CategoriesModule,
    JobsModule,
    SkillsModule,
    LinksModule,
    ApplicationsModule,
    InterviewsModule,
    OffersModule,
    ApprovalsModule,
    NotificationsAdminModule,
    AnalyticsModule,
    UsersModule,
    RolesModule,
    AuditAdminModule,
    PrivacyAdminModule,
    SettingsAdminModule,
    // 兜底视图路由必须最后注册
    ViewModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(IdentityMiddleware).forRoutes('*');
  }
}
