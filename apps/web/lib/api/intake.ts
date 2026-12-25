import { api } from '@/lib/api';
import type {
  IntakeDraft,
  IntakeDraftData,
  IntakeSubmitResult,
  SignedIntakeForm,
} from '@/types/intake';

/** A new patient who sent in the form and has no appointment yet. */
export interface WaitingPatient {
  id: string;
  submittedAt: string;
  phone: string;
  patient: { id: string; first_name: string; last_name: string; date_of_birth: string | null };
}

export const intakeApi = {
  /** A sign-up link staff can send to new patients. Admins and managers only. */
  createLink(): Promise<{ url: string; expiresAt: string }> {
    return api.post('/intake/links', undefined);
  },

  waiting(): Promise<WaitingPatient[]> {
    return api.get('/intake-submissions/waiting');
  },

  /** The forms a patient has signed, newest first. */
  signedForms(patientId: string): Promise<SignedIntakeForm[]> {
    return api.get(`/intake-submissions?patientId=${encodeURIComponent(patientId)}`);
  },

  /** Records that the signed-in clinician has gone through the form. */
  markReviewed(id: string): Promise<{ reviewed: true }> {
    return api.put(`/intake-submissions/${id}/review`, {});
  },

  /** Exchange a signed clinic link for a new draft capability. */
  async createDraft(linkToken: string): Promise<IntakeDraft> {
    const draft = await api.post<IntakeDraft>('/intake/drafts', { linkToken });
    if (draft.accessToken && typeof window !== 'undefined') {
      sessionStorage.setItem(`intake-token-${draft.id}`, draft.accessToken);
    }
    return draft;
  },

  /** Fetch a draft by id */
  getDraft(id: string): Promise<IntakeDraft> {
    return api.get<IntakeDraft>(`/intake/drafts/${id}`, { headers: intakeHeaders(id) });
  },

  /** Partial-update (auto-save) one or more sections */
  updateDraft(id: string, data: Partial<IntakeDraftData>): Promise<IntakeDraft> {
    return api.patch<IntakeDraft>(`/intake/drafts/${id}`, data, { headers: intakeHeaders(id) });
  },

  /**
   * Submit a draft — idempotent via Idempotency-Key header.
   * Caller must provide a stable idempotencyKey (e.g. crypto.randomUUID stored in localStorage).
   */
  submitDraft(id: string, idempotencyKey: string): Promise<IntakeSubmitResult> {
    return api.post<IntakeSubmitResult>(
      `/intake/drafts/${id}/submit`,
      {},
      { headers: { ...intakeHeaders(id), 'Idempotency-Key': idempotencyKey } },
    );
  },
};

function intakeHeaders(id: string): Record<string, string> {
  const token = typeof window !== 'undefined' ? sessionStorage.getItem(`intake-token-${id}`) : null;
  return token ? { 'X-Intake-Token': token } : {};
}
