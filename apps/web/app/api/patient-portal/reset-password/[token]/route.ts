import { tokenLinkRoutes } from '@/lib/http/auth-proxy';

/** Patient password reset link (public). */
export const { GET, POST } = tokenLinkRoutes(
  '/patient-auth/reset-password',
  'patient',
  'Could not reset password',
);
