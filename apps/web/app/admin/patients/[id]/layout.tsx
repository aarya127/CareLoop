'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import PatientPageLinks from '@/components/patients/patient-page-links';
import { apiFetch } from '@/lib/http/api-fetch';

interface Props {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

/** Names the patient on each of their pages, and leads back to their record. */
export default function PatientPagesLayout({ children, params }: Props) {
  const { id } = use(params);
  const [name, setName] = useState('');

  useEffect(() => {
    let current = true;
    setName('');
    apiFetch<{ firstName?: string; lastName?: string }>(`/patients/${id}`)
      .then((p) => current && setName(`${p.firstName ?? ''} ${p.lastName ?? ''}`.trim()))
      .catch(() => {}); // each page reports its own loading errors
    return () => {
      current = false;
    };
  }, [id]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white px-6 py-4">
        <div>
          <Link
            href={`/admin/patient-record?id=${encodeURIComponent(id)}`}
            className="text-sm text-indigo-700 hover:underline"
          >
            ← Back to patient record
          </Link>
          <p className="text-lg font-semibold text-gray-900">{name || 'Patient'}</p>
        </div>
        <PatientPageLinks patientId={id} />
      </div>
      {children}
    </>
  );
}
