import { Controller, Get, Post, Patch, Param, Body, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { RemindersService } from './reminders.service';
import { AppointmentWindowDto, CreateReminderDto, ReminderHistoryQueryDto } from './dto';

@Controller('reminders')
export class RemindersController {
  constructor(private readonly remindersService: RemindersService) {}

  @Get('history')
  getHistory(@Req() req: any, @Query() query: ReminderHistoryQueryDto) {
    return this.remindersService.getHistory(req.user.practiceId, query);
  }

  @Get('patient/:patientId')
  findByPatient(@Param('patientId') patientId: string, @Req() req: any) {
    return this.remindersService.findByPatientId(req.user.practiceId, patientId);
  }

  /** Overdue tasks staff can mark complete; same list the patient sees in the portal. */
  @Get('patient/:patientId/overdue')
  findOverdue(@Param('patientId') patientId: string, @Req() req: any) {
    return this.remindersService.findOverdueAlerts(req.user.practiceId, patientId);
  }

  /** Latest reminder for each appointment starting in the window. */
  @Get('by-appointment')
  findLatestByAppointment(@Query() query: AppointmentWindowDto, @Req() req: any) {
    return this.remindersService.findLatestByAppointment(req.user.practiceId, query);
  }

  @Get('appointment/:appointmentId')
  findByAppointment(@Param('appointmentId') appointmentId: string, @Req() req: any) {
    return this.remindersService.findByAppointmentId(req.user.practiceId, appointmentId);
  }

  @Get('pending')
  findPending(@Req() req: any) {
    return this.remindersService.findPending(req.user.practiceId);
  }

  @Post()
  create(@Body() dto: CreateReminderDto, @Req() req: any) {
    return this.remindersService.create(req.user.practiceId, dto);
  }

  /** Send a specific reminder immediately. Rate-limited to 20/min. */
  @Post(':id/send')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  sendNow(@Param('id') id: string, @Req() req: any) {
    return this.remindersService.sendNow(req.user.practiceId, id);
  }

  @Patch(':id/sent')
  markSent(@Param('id') id: string, @Req() req: any) {
    return this.remindersService.markSent(req.user.practiceId, id);
  }

  @Patch(':id/complete')
  complete(@Param('id') id: string, @Req() req: any) {
    return this.remindersService.complete(req.user.practiceId, id);
  }

  @Patch(':id/cancel')
  cancel(@Param('id') id: string, @Req() req: any) {
    return this.remindersService.cancel(req.user.practiceId, id);
  }
}
