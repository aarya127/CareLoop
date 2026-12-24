import { apiFetch } from '../http/api-fetch';

export type ReminderChannel = 'sms' | 'email' | 'push';
export type ReminderStatus = 'pending' | 'sending' | 'sent' | 'failed' | 'cancelled' | 'completed';

export interface Reminder {
  id: string;
  practiceId: string;
  patientId: string;
  appointmentId?: string | null;
  channel: ReminderChannel;
  type: string;
  status: ReminderStatus;
  scheduledAt: string;
  sentAt?: string | null;
  failReason?: string | null;
  retryCount: number;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

/** A task more than 90 days overdue, as shown to both patients and staff. */
export interface OverdueTask {
  id: string;
  type: string;
  dueAt: string;
}

const OVERDUE_TASK_TITLES: Record<string, string> = {
  recall: 'Book your check-up',
  payment_due: 'Outstanding payment',
};

export const overdueTaskTitle = (type: string): string =>
  OVERDUE_TASK_TITLES[type] ?? 'Message from your practice';

export const formatDueDate = (dueAt: string): string =>
  new Date(dueAt).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

export interface ScheduleReminderInput {
  practiceId: string;
  patientId: string;
  appointmentId?: string;
  channel: ReminderChannel;
  type: string;
  /** Left out for SMS, the patient's number on file is used. */
  to?: string;
  subject?: string;
  body: string;
  scheduledAt: string;
  metadata?: Record<string, unknown>;
}

export const REMINDER_STATUS_LABELS: Record<ReminderStatus, string> = {
  pending: 'Scheduled',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Failed',
  cancelled: 'Cancelled',
  completed: 'Completed',
};

export const REMINDER_STATUS_COLORS: Record<ReminderStatus, string> = {
  pending: 'bg-blue-100 text-blue-700',
  sending: 'bg-blue-100 text-blue-700',
  sent: 'bg-green-100 text-green-700',
  failed: 'bg-red-100 text-red-600',
  cancelled: 'bg-gray-100 text-gray-500',
  completed: 'bg-green-100 text-green-700',
};

export const remindersApi = {
  /** The latest reminder for each appointment starting in the window. */
  latestByAppointment: (window: { from: string; to: string }) =>
    apiFetch<Reminder[]>(`/reminders/by-appointment?${new URLSearchParams(window)}`),

  overdueForPatient: (patientId: string) =>
    apiFetch<OverdueTask[]>(`/reminders/patient/${encodeURIComponent(patientId)}/overdue`),

  history: (params: {
    practiceId: string;
    patientId?: string;
    channel?: string;
    status?: string;
  }) => {
    const qs = new URLSearchParams(
      Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined)) as Record<
        string,
        string
      >,
    );
    return apiFetch<Reminder[]>(`/reminders/history?${qs}`);
  },

  schedule: (dto: ScheduleReminderInput) =>
    apiFetch<Reminder>('/messaging/reminders/schedule', {
      method: 'POST',
      body: JSON.stringify(dto),
    }),

  sendNow: (id: string) => apiFetch<Reminder>(`/reminders/${id}/send`, { method: 'POST' }),

  complete: (id: string) => apiFetch<Reminder>(`/reminders/${id}/complete`, { method: 'PATCH' }),

  cancel: (id: string) => apiFetch<Reminder>(`/reminders/${id}/cancel`, { method: 'PATCH' }),
};
