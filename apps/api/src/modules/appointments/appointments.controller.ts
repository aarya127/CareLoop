import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Req,
  Res,
  Headers,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { APPT_EVENTS_CHANNEL } from './appointments.service';
import { getRedisClient } from '../../config/redis';
import {
  CreateAppointmentDto,
  RescheduleDto,
  CancelDto,
  GetSlotsDto,
  ListAppointmentsQueryDto,
} from './dto';

@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointmentsService: AppointmentsService) {}

  /** GET /appointments?providerId=&patientId=&from=&to=&status= (practice from session) */
  @Get()
  findAll(@Query() query: ListAppointmentsQueryDto, @Req() req: any) {
    return this.appointmentsService.findAll(req.user.practiceId, query);
  }

  /** GET /appointments/providers — choices for the booking form. */
  @Get('providers')
  findProviders(@Req() req: any) {
    return this.appointmentsService.findProviders(req.user.practiceId);
  }

  /** GET /appointments/availability?providerId=&date=YYYY-MM-DD&duration=30 (practice from session) */
  @Get('availability')
  getAvailability(@Query() query: GetSlotsDto, @Req() req: any) {
    return this.appointmentsService.getAvailability(req.user.practiceId, query);
  }

  /**
   * GET /appointments/events?practiceId=
   *
   * Server-Sent Events endpoint for the live appointment board.
   * Streams Redis pub/sub messages for the practice to the browser.
   * The client uses the native EventSource API (no library needed).
   *
   * Works across multiple API replicas because events flow through Redis.
   * The connection is long-lived; nginx must have proxy_read_timeout >= 90s
   * and X-Accel-Buffering: no to prevent response buffering.
   */
  @Get('events')
  async streamEvents(@Req() req: any, @Res() reply: any): Promise<void> {
    // Tenancy from the authenticated session — never a client-supplied query param,
    // otherwise any user could subscribe to another practice's live stream.
    const practiceId: string = req.user.practiceId;
    const res: import('http').ServerResponse = reply.raw;

    res.writeHead(200, {
      // Writing to the raw response skips Fastify, so carry over its CORS headers;
      // without them the browser refuses the stream.
      ...reply.getHeaders(),
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no', // tells nginx NOT to buffer this response
    });
    // Flush headers immediately
    res.write(': connected\n\n');

    // Dedicated subscriber connection (Redis subscriber mode is exclusive)
    const subscriber = getRedisClient().duplicate();
    await subscriber.subscribe(APPT_EVENTS_CHANNEL(practiceId));

    const onMessage = (_channel: string, message: string) => {
      res.write(`data: ${message}\n\n`);
    };
    subscriber.on('message', onMessage);

    // Heartbeat keeps the connection alive through proxies that close idle streams
    const heartbeat = setInterval(() => {
      res.write(': heartbeat\n\n');
    }, 25_000);

    req.raw.on('close', () => {
      clearInterval(heartbeat);
      subscriber.off('message', onMessage);
      void subscriber.unsubscribe().finally(() => subscriber.disconnect());
    });
  }

  /** GET /appointments/:id */
  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.appointmentsService.findById(req.user.practiceId, id);
  }

  /** POST /appointments  (supports Idempotency-Key header) */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body() dto: CreateAppointmentDto,
    @Req() req: any,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.appointmentsService.create(req.user.practiceId, dto, idempotencyKey, req.user.id);
  }

  /** PATCH /appointments/:id/reschedule */
  @Patch(':id/reschedule')
  reschedule(@Param('id') id: string, @Body() dto: RescheduleDto, @Req() req: any) {
    return this.appointmentsService.reschedule(req.user.practiceId, id, dto, req.user.id);
  }

  /** PATCH /appointments/:id/cancel */
  @Patch(':id/cancel')
  @HttpCode(HttpStatus.OK)
  cancel(@Param('id') id: string, @Body() dto: CancelDto, @Req() req: any) {
    return this.appointmentsService.cancel(req.user.practiceId, id, dto, req.user.id);
  }

  /** DELETE /appointments/:id  (alias for cancel) */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @Req() req: any) {
    await this.appointmentsService.cancel(req.user.practiceId, id, {}, req.user.id);
  }
}
