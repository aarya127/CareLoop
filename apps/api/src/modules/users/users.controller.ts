import { Body, Controller, Get, Param, Post, Put, Req } from '@nestjs/common';
import { AUTH_ROLES } from '../auth/auth.constants';
import { RequireRole } from '../../common/guards';
import { UsersService } from './users.service';
import { RemoveUserDto, UpdateUserDto } from './dto';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  @RequireRole(AUTH_ROLES.ADMIN)
  findAll(@Req() req: any) {
    return this.usersService.findAll(req.user.practiceId);
  }

  @Get(':id')
  @RequireRole(AUTH_ROLES.ADMIN)
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.usersService.findById(req.user.practiceId, id);
  }

  @Put(':id')
  @RequireRole(AUTH_ROLES.ADMIN)
  update(@Param('id') id: string, @Req() req: any, @Body() dto: UpdateUserDto) {
    return this.usersService.update(req.user.practiceId, id, dto);
  }

  @Post(':id/remove')
  @RequireRole(AUTH_ROLES.ADMIN)
  remove(@Param('id') id: string, @Req() req: any, @Body() body: RemoveUserDto) {
    return this.usersService.remove(req.user.practiceId, req.user.id, id, body?.reason);
  }
}
