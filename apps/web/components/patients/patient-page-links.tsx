'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/auth/auth-context';
import { FRONT_OFFICE_ROLES } from '@/lib/auth/types';

/** Links to a patient's pages outside the record. Billing is for the front office only. */
export default function PatientPageLinks({ patientId }: { patientId: string }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const pages = [
    ...(user && FRONT_OFFICE_ROLES.includes(user.role) ? [['billing', 'Billing']] : []),
    ['insurance', 'Insurance'],
    ['documents', 'Documents'],
    ['sign-up-form', 'Sign-up form'],
  ];

  return (
    <nav aria-label="Patient pages" className="flex flex-wrap gap-2">
      {pages.map(([slug, label]) => {
        const href = `/admin/patients/${patientId}/${slug}`;
        const current = pathname === href;
        return (
          <Link
            key={slug}
            href={href}
            aria-current={current ? 'page' : undefined}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
              current
                ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
            }`}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
