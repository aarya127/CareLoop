import { IsDateString, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

export type MessageChannel = 'sms' | 'email';

class MessageContentDto {
  @IsString()
  patientId!: string;

  @IsIn(['sms', 'email'])
  channel!: MessageChannel;

  @IsOptional()
  @IsString()
  @MaxLength(998)
  subject?: string;

  @IsString()
  @MaxLength(20_000)
  body!: string;

  @IsOptional()
  @IsString()
  reminderId?: string;
}

export class SendMessageDto extends MessageContentDto {
  @IsString()
  @MaxLength(320)
  to!: string;
}

export class ScheduleReminderDto extends MessageContentDto {
  /** Left out for SMS, the patient's own number on file is used. */
  @IsOptional()
  @IsString()
  @MaxLength(320)
  to?: string;

  @IsOptional()
  @IsString()
  appointmentId?: string;

  @IsString()
  @MaxLength(100)
  type!: string;

  @IsDateString()
  scheduledAt!: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

export interface ConversationEntry {
  id: string;
  channel: string;
  type: string;
  status: string;
  scheduledAt: string;
  sentAt?: string | null;
  metadata?: unknown;
}
