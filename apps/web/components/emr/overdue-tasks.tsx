'use client';

import { useEffect, useState } from 'react';
import {
  formatDueDate,
  overdueTaskTitle,
  remindersApi,
  type OverdueTask,
} from '@/lib/api/reminders';

/**
 * Staff view of the overdue tasks this patient sees in their portal. Marking one
 * complete removes it from the patient's Alerts tab. Hidden when there are none.
 */
export default function OverdueTasks({ patientId }: { patientId: string }) {
  const [tasks, setTasks] = useState<OverdueTask[]>([]);
  const [error, setError] = useState('');
  const [completingId, setCompletingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setTasks([]);
    setError('');
    remindersApi
      .overdueForPatient(patientId)
      .then((rows) => {
        if (active) setTasks(rows);
      })
      .catch(() => {
        if (active) setError('Could not load overdue tasks.');
      });
    return () => {
      active = false;
    };
  }, [patientId]);

  const complete = async (id: string) => {
    setCompletingId(id);
    setError('');
    try {
      await remindersApi.complete(id);
      setTasks((current) => current.filter((task) => task.id !== id));
    } catch {
      setError('Could not mark the task complete. Please try again.');
    } finally {
      setCompletingId(null);
    }
  };

  if (tasks.length === 0 && !error) return null;

  return (
    <section
      aria-label="Overdue tasks"
      className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-sm"
    >
      {tasks.length > 0 && (
        <>
          <h2 className="font-semibold text-red-900">Overdue tasks ({tasks.length})</h2>
          <ul className="mt-2 space-y-2">
            {tasks.map((task) => (
              <li key={task.id} className="flex flex-wrap items-center gap-3">
                <span className="text-red-800">
                  {overdueTaskTitle(task.type)} – was due {formatDueDate(task.dueAt)}
                </span>
                <button
                  type="button"
                  onClick={() => complete(task.id)}
                  disabled={completingId !== null}
                  className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {completingId === task.id ? 'Saving…' : 'Mark complete'}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && (
        <p role="alert" className="mt-1 text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
