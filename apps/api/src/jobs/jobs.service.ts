import { Injectable, NotFoundException } from '@nestjs/common';
import { prisma } from '@careloop/db';
import { ALL_QUEUES } from './queues';

export interface QueueMetrics {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
  paused: number;
}

export interface QueueHealth {
  queues: QueueMetrics[];
  totalFailed: number;
  totalWaiting: number;
  collectedAt: string;
}

@Injectable()
export class JobsService {
  /** Returns live BullMQ counts for all queues. */
  async getQueueMetrics(): Promise<QueueHealth> {
    const queues = await Promise.all(
      ALL_QUEUES.map(async ({ name, queue }) => {
        const counts = await queue.getJobCounts(
          'waiting',
          'active',
          'completed',
          'failed',
          'delayed',
          'paused',
        );
        return {
          name,
          waiting: counts.waiting ?? 0,
          active: counts.active ?? 0,
          completed: counts.completed ?? 0,
          failed: counts.failed ?? 0,
          delayed: counts.delayed ?? 0,
          paused: counts.paused ?? 0,
        } satisfies QueueMetrics;
      }),
    );

    return {
      queues,
      totalFailed: queues.reduce((sum, q) => sum + q.failed, 0),
      totalWaiting: queues.reduce((sum, q) => sum + q.waiting + q.delayed, 0),
      collectedAt: new Date().toISOString(),
    };
  }

  /**
   * Returns the practice's dead-lettered jobs (all retries exhausted). `data` can
   * contain patient contact details and message text, so practiceId is required
   * and must come from the session. Records with no practiceId are never returned.
   */
  async listFailedJobs(practiceId: string, filter?: { queue?: string; limit?: number }) {
    return prisma.failedJob.findMany({
      where: {
        practiceId,
        ...(filter?.queue ? { queue: filter.queue } : {}),
        retriedAt: null, // only show unresolved
      },
      orderBy: { failedAt: 'desc' },
      take: filter?.limit ?? 100,
    });
  }

  /** Marks a dead-letter record as retried (caller must re-enqueue separately). */
  async markRetried(practiceId: string, id: string) {
    const job = await prisma.failedJob.findFirst({
      where: { id, practiceId },
      select: { id: true },
    });
    if (!job) throw new NotFoundException('Failed job not found');

    return prisma.failedJob.update({
      where: { id },
      data: { retriedAt: new Date() },
    });
  }
}
