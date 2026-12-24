import { NextRequest, NextResponse } from 'next/server';
import { PATIENT_SESSION_COOKIE } from '@/lib/patient-auth/cookies';
import { getServerApiUrl } from '@/lib/config/api-server';

export async function GET(request: NextRequest) {
  const token = request.cookies.get(PATIENT_SESSION_COOKIE)?.value;
  if (!token) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const res = await fetch(`${getServerApiUrl()}/patient-auth/alerts`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  }).catch(() => null);

  if (!res?.ok) {
    const status = res?.status === 401 ? 401 : 502;
    return NextResponse.json({ error: 'Unable to load alerts' }, { status });
  }
  return NextResponse.json(await res.json());
}
