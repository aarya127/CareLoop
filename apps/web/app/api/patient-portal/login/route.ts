import type { NextRequest } from 'next/server';
import { proxySignIn } from '@/lib/http/auth-proxy';

export const POST = (req: NextRequest) =>
  proxySignIn(req, '/patient-auth/login', 'patient', 'Invalid credentials');
