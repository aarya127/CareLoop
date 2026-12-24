import { tokenLinkRoutes } from '@/lib/http/auth-proxy';

/** Patient portal invitation link (public). */
export const { GET, POST } = tokenLinkRoutes(
  '/patient-auth/invitations/accept',
  'patient',
  'Could not accept invitation',
);
