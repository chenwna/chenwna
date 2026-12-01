import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { OffersService } from '../offers/offers.service';

@Controller('api/admin')
@RequirePermissions('offer.approve')
export class ApprovalsController {
  constructor(private readonly offers: OffersService) {}

  @Get('approvals')
  async list(@Query('tab') tab: string) {
    return { items: await this.offers.approvals(tab === 'handled' ? 'handled' : 'pending') };
  }

  @Get('approvals/:id')
  async detail(@Param('id') id: string) {
    return this.offers.detail(id);
  }

  @Post('offers/:id/approve')
  async approve(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.offers.approve(id, body?.comment, req);
  }

  @Post('offers/:id/reject')
  async reject(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.offers.reject(id, body?.comment, req);
  }

  @Post('offers/:id/return')
  async returnForRevision(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.offers.returnForRevision(id, body?.comment, req);
  }
}
