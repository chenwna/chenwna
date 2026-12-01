import { Module } from '@nestjs/common';
import { PublicController } from './public.controller';
import { OffersModule } from '../offers/offers.module';

@Module({ imports: [OffersModule], controllers: [PublicController] })
export class PublicModule {}
