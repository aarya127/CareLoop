import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { RolesGuard, ServiceAccountGuard } from '../../common/guards';
import { MessagingModule } from '../messaging/messaging.module';

@Global()
@Module({
  imports: [MessagingModule],
  controllers: [AuthController],
  providers: [AuthService, PasswordService, SessionService, RolesGuard, ServiceAccountGuard],
  exports: [AuthService, SessionService, RolesGuard, ServiceAccountGuard],
})
export class AuthModule {}
