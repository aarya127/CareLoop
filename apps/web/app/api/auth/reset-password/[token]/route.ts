import { tokenLinkRoutes } from '@/lib/http/auth-proxy';

/** Staff password reset link (public). */
export const { GET, POST } = tokenLinkRoutes(
  '/auth/reset-password',
  'user',
  'Could not reset password',
);
