'use client';

import { useEffect, useState } from 'react';
import { formatDueDate, overdueTaskTitle, type OverdueTask } from '@/lib/api/reminders';

export type PatientAlertsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; items: OverdueTask[] };

export function usePatientAlerts(enabled: boolean): PatientAlertsState {
  const [state, setState] = useState<PatientAlertsState>({ status: 'loading' });

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    fetch('/api/patient-portal/alerts', { credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error(`Alerts request failed (${res.status})`);
        const items = (await res.json()) as OverdueTask[];
        if (active) setState({ status: 'ready', items });
      })
      .catch(() => {
        if (active) setState({ status: 'error' });
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return state;
}

export function PatientAlerts({ alerts }: { alerts: PatientAlertsState }) {
  if (alerts.status === 'loading') {
    return <p className="text-sm text-slate-500">Loading your alerts…</p>;
  }
  // Never let a failed request look like "nothing overdue".
  if (alerts.status === 'error') {
    return (
      <p role="alert" className="text-sm text-slate-700">
        We couldn’t load your alerts. Please refresh the page to try again.
      </p>
    );
  }
  if (alerts.items.length === 0) {
    return <p className="text-sm text-slate-600">You have no overdue tasks.</p>;
  }

  return (
    <>
      <p className="mb-4 text-sm text-slate-600">
        Please contact your dental practice to complete these.
      </p>
      <ul className="space-y-3">
        {alerts.items.map((alert) => (
          <li key={alert.id} className="rounded-xl border border-red-300 bg-red-50 p-4">
            <p className="font-medium text-red-900">{overdueTaskTitle(alert.type)}</p>
            <p className="mt-1 text-sm font-semibold text-red-700">Not complete – overdue</p>
            <p className="mt-1 text-sm text-red-800">Was due {formatDueDate(alert.dueAt)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
