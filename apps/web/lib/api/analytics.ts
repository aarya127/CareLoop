import { apiFetch } from '../http/api-fetch';

export interface CoreMetrics {
  noShowRatePct: number;
  sameDayVacancyRatePct: number;
  communicationConversionPct: number;
  recallCompliancePct: number;
  treatmentAcceptancePct: number;
  appointmentsInRange: number;
  conversationsInRange: number;
  patientsTotal: number;
}

export interface KpiItem {
  key: string;
  value: number;
  unit: string;
  decision: string;
  automation: string;
}

export interface DecisionAction {
  actionKey: string;
  trigger: string;
  decision: string;
  automation: string;
  priority: 'high' | 'medium' | 'low';
}

export interface KpisResponse {
  phase: string;
  rangeDays: number;
  metrics: KpiItem[];
  actions: DecisionAction[];
}

export interface OverviewResponse {
  phase: string;
  rangeDays: number;
  metrics: CoreMetrics;
  decisions: DecisionAction[];
}

export interface AppointmentStatsResponse {
  rangeDays: number;
  appointmentsInRange: number;
  noShowRatePct: number;
  sameDayVacancyRatePct: number;
}

export interface PaymentsByStatusEntry {
  count: number;
  amountCents: number;
}

export interface PaymentsDailyEntry {
  date: string;
  amountCents: number;
  amountDollars: number;
}

export interface PaymentsResponse {
  rangeDays: number;
  currency: string;
  totalPaidCents: number;
  totalPaidDollars: number;
  totalOutstandingCents: number;
  totalOutstandingDollars: number;
  paymentsReceived: number;
  paymentsReceivedCents: number;
  byStatus: Record<string, PaymentsByStatusEntry>;
  dailyTrend: PaymentsDailyEntry[];
  generatedAt: string;
}

export interface NoShowDailyEntry {
  date: string;
  noShow: number;
  total: number;
  ratePct: number;
}

export interface NoShowTrendResponse {
  rangeDays: number;
  noShowRatePct: number;
  totalNoShows: number;
  totalAppointments: number;
  statusBreakdown: Record<string, number>;
  dailyTrend: NoShowDailyEntry[];
  generatedAt: string;
}

export interface PatientStatsResponse {
  total: number;
  newPatients30d: number;
}

// The API scopes analytics to the signed-in user's practice; no practice id is sent.
/** GET /auth/admin-overview */
export interface AdminOverview {
  users: {
    total: number;
    active: number;
    newThisMonth: number;
    leftThisMonth: number;
    monthlyGrowthPct: number;
    leftReasons: Array<{ reason: string; count: number }>;
  };
  patients: {
    total: number;
    newThisMonth: number;
  };
  appointments: {
    thisMonth: number;
    completedThisMonth: number;
    completionRatePct: number;
  };
  activity: {
    transcriptsThisMonth: number;
    conversationsThisMonth: number;
  };
}

function qs(rangeDays: number) {
  return `?rangeDays=${rangeDays}`;
}

export const analyticsApi = {
  overview: (rangeDays = 30) => apiFetch<OverviewResponse>(`/analytics/overview${qs(rangeDays)}`),

  kpis: (rangeDays = 30) => apiFetch<KpisResponse>(`/analytics/kpis${qs(rangeDays)}`),

  appointments: (rangeDays = 30) =>
    apiFetch<AppointmentStatsResponse>(`/analytics/appointments${qs(rangeDays)}`),

  payments: (rangeDays = 30) => apiFetch<PaymentsResponse>(`/analytics/payments${qs(rangeDays)}`),

  noShow: (rangeDays = 30) => apiFetch<NoShowTrendResponse>(`/analytics/no-show${qs(rangeDays)}`),

  patients: () => apiFetch<PatientStatsResponse>('/analytics/patients'),
};
