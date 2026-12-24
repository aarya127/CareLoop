import { hashToken } from '../../modules/auth/auth.utils';
import { PATIENT_SESSION_COOKIE } from '../../modules/patient-auth/patient-auth.constants';

type RateLimitedRequest = Record<string, any>;

/**
 * Who a request counts against. Signed-in staff each get their own allowance: a
 * clinic shares one internet address, and requests relayed by the web server all
 * share its address. SessionAuthGuard runs first, so req.user is already verified.
 */
export async function rateLimitKey(req: RateLimitedRequest): Promise<string> {
  return req.user?.id ? `user:${req.user.id}` : String(req.ip);
}

/**
 * For patient-portal routes behind PatientAuthGuard only. That guard runs after the
 * rate limiter, so the session token (hashed) stands in for the patient; an invalid
 * token is then rejected by the guard.
 */
export async function patientSessionRateLimitKey(req: RateLimitedRequest): Promise<string> {
  const bearer = req.headers?.authorization;
  const token =
    req.cookies?.[PATIENT_SESSION_COOKIE] ??
    (bearer?.startsWith('Bearer ') ? bearer.slice(7) : undefined);
  return token ? `patient:${hashToken(token)}` : String(req.ip);
}
