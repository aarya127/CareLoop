import { Body, Controller, Get, Param, Post, Put, Req } from '@nestjs/common';
import { RequireRole } from '../../common/guards';
import { MANAGEMENT_ROLES } from '../auth/auth.constants';
import { SaveProviderDto } from './dto';
import { ProvidersService } from './providers.service';

type StaffRequest = { user: { id: string; practiceId: string } };

@Controller('providers')
@RequireRole(...MANAGEMENT_ROLES)
export class ProvidersController {
  constructor(private readonly providers: ProvidersService) {}

  @Get()
  findAll(@Req() req: StaffRequest) {
    return this.providers.findAll(req.user.practiceId);
  }

  @Post()
  create(@Body() dto: SaveProviderDto, @Req() req: StaffRequest) {
    return this.providers.save(req.user.practiceId, null, dto, req.user.id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: SaveProviderDto, @Req() req: StaffRequest) {
    return this.providers.save(req.user.practiceId, id, dto, req.user.id);
  }
}
