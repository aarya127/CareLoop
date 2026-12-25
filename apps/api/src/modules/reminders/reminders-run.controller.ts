import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { runReminders } from '@careloop/worker/dist/reminders/run';
import { Public } from '../../common/decorators';

const MIN_SECRET_LENGTH = 32;

// Hashing first gives both sides the same length, so nothing about the secret leaks.
const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Sends the reminders that are due, for a free scheduler to call (see
 * .github/workflows/reminders.yml). It takes no input and returns only counts, so the
 * most a leaked secret allows is running the schedule early.
 */
@Controller('reminders')
export class RemindersRunController {
  @Post('run')
  @Public()
  @HttpCode(HttpStatus.OK)
  async run(@Headers('x-cron-secret') given?: string) {
    const secret = process.env.REMINDERS_CRON_SECRET ?? '';
    // Without a proper secret the endpoint does not exist.
    if (secret.length < MIN_SECRET_LENGTH) throw new NotFoundException();
    if (typeof given !== 'string' || !timingSafeEqual(digest(given), digest(secret))) {
      throw new UnauthorizedException();
    }

    const result = await runReminders();
    if (result.problem) throw new ServiceUnavailableException(result.problem);
    return result;
  }
}
