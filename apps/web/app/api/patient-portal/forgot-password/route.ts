import type { NextRequest } from 'next/server';
import { proxyForgotPassword } from '@/lib/http/auth-proxy';

export const POST = (req: NextRequest) => proxyForgotPassword(req, '/patient-auth/forgot-password');
