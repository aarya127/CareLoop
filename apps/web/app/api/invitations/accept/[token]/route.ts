import { tokenLinkRoutes } from '@/lib/http/auth-proxy';

/** Staff invitation link (public). */
export const { GET, POST } = tokenLinkRoutes(
  '/invitations/accept',
  'user',
  'Could not accept invitation',
);
