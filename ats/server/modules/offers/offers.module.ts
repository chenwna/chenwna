import { Module } from '@nestjs/common';
import { OffersController } from './offers.controller';
import { OffersService } from './offers.service';
import { OfferExpiryService } from './offer-expiry.service';

@Module({
  controllers: [OffersController],
  providers: [OffersService, OfferExpiryService],
  exports: [OffersService],
})
export class OffersModule {}
