import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OffersService } from './offers.service';

const THIRTY_MINUTES = 30 * 60 * 1000;

@Injectable()
export class OfferExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OfferExpiryService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly offers: OffersService) {}

  onModuleInit() {
    this.timer = setInterval(() => { void this.run(); }, THIRTY_MINUTES);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async run() {
    try {
      const expired = await this.offers.expireAll();
      if (expired) this.logger.log(`Offer 过期处理完成，共 ${expired} 条`);
    } catch (error) {
      this.logger.warn(`Offer 过期处理失败：${(error as Error).message}`);
    }
  }
}
