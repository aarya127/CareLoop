import { api } from '../api';

/** One stretch of work on one weekday. Minutes count from midnight, clinic time. */
export interface WorkingHours {
  dayOfWeek: number; // 0 = Sunday
  startMin: number;
  endMin: number;
}

export interface ProviderInput {
  name: string;
  specialty?: string;
  isActive: boolean;
  hours: WorkingHours[];
}

export interface Provider extends Omit<ProviderInput, 'specialty'> {
  id: string;
  specialty: string | null;
}

export const providersApi = {
  list: () => api.get<Provider[]>('/providers'),
  save: (id: string | null, input: ProviderInput) =>
    id ? api.put<Provider>(`/providers/${id}`, input) : api.post<Provider>('/providers', input),
};

/** 540 → "09:00", the value a time input takes. */
export function minutesToTime(minutes: number): string {
  const capped = Math.min(minutes, 1439); // a time input has no 24:00
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(capped / 60))}:${pad(capped % 60)}`;
}

export function timeToMinutes(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}
