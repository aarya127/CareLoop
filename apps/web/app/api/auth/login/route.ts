import type { NextRequest } from 'next/server';
import { proxySignIn } from '@/lib/http/auth-proxy';

export const POST = (req: NextRequest) =>
  proxySignIn(req, '/auth/login', 'user', 'Invalid credentials');
