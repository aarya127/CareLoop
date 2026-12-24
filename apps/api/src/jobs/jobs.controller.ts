import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Req,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { JobsService } from './jobs.service';
import { RequireRole } from '../common/guards';
import { AUTH_ROLES, MANAGEMENT_ROLES } from '../modules/auth/auth.constants';

/**
 * Internal dashboard endpoints for queue health + dead-letter management.
 * Management only; admin role for retry actions. Dead-letter records are always
 * scoped to the caller's practice, taken from the session.
 */
@Controller('jobs')
@RequireRole(...MANAGEMENT_ROLES)
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  /**
   * GET /jobs/metrics
   * Returns live BullMQ job counts per queue.
   * Useful for monitoring dashboards and alerting on backlog growth.
   */
  @Get('metrics')
  getMetrics() {
    return this.jobsService.getQueueMetrics();
  }

  /**
   * GET /jobs/failed
   * Lists the practice's dead-letter records — jobs that exhausted all retries.
   * Query params: queue, limit (max 200)
   */
  @Get('failed')
  listFailed(
    @Req() req: { user: { practiceId: string } },
    @Query('queue') queue?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const limit = limitRaw ? Math.min(parseInt(limitRaw, 10), 200) : 100;
    if (limitRaw && isNaN(limit)) throw new BadRequestException('limit must be a number');
    return this.jobsService.listFailedJobs(req.user.practiceId, { queue, limit });
  }

  /**
   * POST /jobs/failed/:id/retry
   * Marks a dead-letter record as retried.
   * The caller is responsible for re-enqueuing the job via the appropriate endpoint.
   */
  @Post('failed/:id/retry')
  @RequireRole(AUTH_ROLES.ADMIN)
  @HttpCode(HttpStatus.OK)
  retryFailed(@Param('id') id: string, @Req() req: { user: { practiceId: string } }) {
    return this.jobsService.markRetried(req.user.practiceId, id);
  }
}
