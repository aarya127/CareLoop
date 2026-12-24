/**
 * Authentication & Authorization Types
 * JWT-based auth with scoped permissions for RBAC
 */

// Permission scopes
export type AuthScope =
  | 'PATIENT_READ'
  | 'PATIENT_WRITE'
  | 'APPT_READ'
  | 'APPT_WRITE'
  | 'COMMS_READ'
  | 'COMMS_WRITE'
  | 'VOIP_CALL'
  | 'VOIP_RECORD'
  | 'AUDIT_READ'
  | 'ADMIN_ACCESS'
  | 'PII_REVEAL';

// User roles, named as the API names them
export type UserRole = 'admin' | 'manager' | 'provider' | 'hygienist' | 'staff';

// Who the API lets in; keep in step with the API's auth.constants.ts.
export const MANAGEMENT_ROLES: UserRole[] = ['admin', 'manager'];
export const FRONT_OFFICE_ROLES: UserRole[] = ['admin', 'manager', 'staff'];

// User session
export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  scopes: AuthScope[];
  assignedPatientIds?: string[]; // For doctors - only their patients
  practiceId: string;
  profilePictureUrl?: string;
  createdAt: Date;
  lastLoginAt: Date;
}

// JWT token payload
export interface JWTPayload {
  sub: string; // user id
  email: string;
  role: UserRole;
  scopes: AuthScope[];
  practice_id: string;
  assigned_patient_ids?: string[];
  iat: number;
  exp: number;
  jti: string; // JWT ID for revocation
}

// Auth context
export interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  hasScope: (scope: AuthScope) => boolean;
  hasAnyScope: (scopes: AuthScope[]) => boolean;
  hasAllScopes: (scopes: AuthScope[]) => boolean;
  canAccessPatient: (patientId: string) => boolean;
  login: (email: string, password: string) => Promise<boolean>;
  signup: (input: SignupInput) => Promise<boolean>;
  logout: () => Promise<void>;
  refreshToken: () => Promise<void>;
}

/** Self-serve organization signup payload (new practice + first admin). */
export interface SignupInput {
  practiceName: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

const TEAM_SCOPES: AuthScope[] = [
  'PATIENT_READ',
  'PATIENT_WRITE',
  'APPT_READ',
  'APPT_WRITE',
  'COMMS_READ',
  'COMMS_WRITE',
  'VOIP_CALL',
  'VOIP_RECORD',
  'PII_REVEAL',
];

// Role-based scope mappings
export const ROLE_SCOPES: Record<UserRole, AuthScope[]> = {
  admin: [
    'PATIENT_READ',
    'PATIENT_WRITE',
    'APPT_READ',
    'APPT_WRITE',
    'COMMS_READ',
    'COMMS_WRITE',
    'VOIP_CALL',
    'VOIP_RECORD',
    'AUDIT_READ',
    'ADMIN_ACCESS',
    'PII_REVEAL',
  ],
  manager: TEAM_SCOPES,
  provider: TEAM_SCOPES,
  staff: TEAM_SCOPES,
  hygienist: ['PATIENT_READ', 'APPT_READ', 'APPT_WRITE', 'COMMS_READ', 'COMMS_WRITE', 'VOIP_CALL'],
};
