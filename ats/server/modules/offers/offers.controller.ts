import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import { RequirePermissions } from '../../common/auth/require-permissions.decorator';
import { OffersService } from './offers.service';

@Controller('api/admin/offers')
export class OffersController {
  constructor(private readonly service: OffersService) {}

  @Get()
  @RequirePermissions('offer.view')
  async list(@Query() query: Record<string, any>, @Req() req: Request) {
    return this.service.list(query, req.authz?.companyScopes);
  }

  @Post('expire-now')
  @RequirePermissions('offer.manage')
  async expireNow() {
    const expired = await this.service.expireAll();
    return { expired };
  }

  @Post()
  @RequirePermissions('offer.manage')
  async create(@Body() body: any, @Req() req: Request) {
    return this.service.create(body, req);
  }

  @Get(':id')
  @RequirePermissions('offer.view')
  async detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @Patch(':id')
  @RequirePermissions('offer.manage')
  async update(@Param('id') id: string, @Body() body: any, @Req() req: Request) {
    return this.service.update(id, body, req);
  }

  @Post(':id/submit')
  @RequirePermissions('offer.manage')
  async submit(@Param('id') id: string, @Req() req: Request) {
    return this.service.submit(id, req);
  }

  @Post(':id/send')
  @RequirePermissions('offer.manage')
  async send(@Param('id') id: string, @Req() req: Request) {
    return this.service.send(id, req);
  }

  @Post(':id/cancel')
  @RequirePermissions('offer.manage')
  async cancel(@Param('id') id: string, @Req() req: Request) {
    return this.service.cancel(id, req);
  }

  @Post(':id/archive')
  @RequirePermissions('offer.manage')
  async archive(@Param('id') id: string, @Req() req: Request) {
    return this.service.archive(id, req);
  }

  @Post(':id/confirm-onboard')
  @RequirePermissions('offer.manage')
  async confirmOnboard(@Param('id') id: string, @Req() req: Request) {
    return this.service.confirmOnboard(id, req);
  }
}
