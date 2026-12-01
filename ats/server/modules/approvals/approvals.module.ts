import { Module } from '@nestjs/common';
import { ApprovalsController } from './approvals.controller';
import { OffersModule } from '../offers/offers.module';

@Module({ imports: [OffersModule], controllers: [ApprovalsController] })
export class ApprovalsModule {}
