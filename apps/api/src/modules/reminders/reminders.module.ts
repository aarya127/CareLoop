import { Module } from '@nestjs/common';
import { RemindersController } from './reminders.controller';
import { RemindersRunController } from './reminders-run.controller';
import { RemindersService } from './reminders.service';
import { RemindersRepository } from './reminders.repository';
import { MessagingModule } from '../messaging/messaging.module';

@Module({
  imports: [MessagingModule],
  controllers: [RemindersRunController, RemindersController],
  providers: [RemindersService, RemindersRepository],
  exports: [RemindersService],
})
export class RemindersModule {}
