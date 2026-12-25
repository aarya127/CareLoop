export type IntakeDraftStatus = 'draft' | 'submitted';

export interface DemographicsData {
  firstName?: string;
  lastName?: string;
  dateOfBirth?: string;
  email?: string;
  phone?: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zip?: string;
  };
  preferredName?: string;
  gender?: string;
  preferredContact?: string;
  referredBy?: string;
  /** 'other' when a parent, guardian or substitute decision-maker fills in the form. */
  filledBy?: 'self' | 'other';
  guardian?: EmergencyContactData;
}

export interface EmergencyContactData {
  name?: string;
  relationship?: string;
  phone?: string;
}

export interface InsuranceData {
  payerName?: string;
  planName?: string;
  memberId?: string;
  groupNumber?: string;
  subscriber?: 'self' | 'other';
  subscriberName?: string;
  subscriberRelationship?: string;
  subscriberDateOfBirth?: string;
}

export interface PaymentData {
  responsible?: 'self' | 'other';
  name?: string;
  phone?: string;
}

export interface PhysicianData {
  name?: string;
  phone?: string;
  none?: boolean;
  specialists?: string;
  lastCheckup?: string;
}

export interface HealthAnswer {
  key: string;
  answer: 'yes' | 'no' | 'unsure';
  details?: string;
}

export interface MedicationEntry {
  name: string;
  dose?: string;
  reason?: string;
}

export interface AllergyEntry {
  allergen: string;
  reaction?: string;
  emergency?: boolean;
}

export interface HealthData {
  physician?: PhysicianData;
  takesMedications?: 'yes' | 'no';
  medications?: MedicationEntry[];
  hasAllergies?: 'yes' | 'no';
  allergies?: AllergyEntry[];
  conditions?: string[];
  noConditions?: boolean;
  answers?: HealthAnswer[];
}

export interface DentalData {
  reason?: string;
  lastVisit?: string;
  lastXrays?: string;
  previousDentist?: string;
  concerns?: string[];
}

export type ConsentKey = 'accurate' | 'privacy' | 'fees' | 'insurance' | 'reminders';
export type ConsentData = Partial<Record<ConsentKey, boolean>> & { signedName?: string };

export interface IntakeDraftData {
  demographics?: DemographicsData;
  emergencyContact?: EmergencyContactData;
  health?: HealthData;
  dental?: DentalData;
  insurance?: InsuranceData;
  secondInsurance?: InsuranceData;
  payment?: PaymentData;
  notes?: string;
  consent?: ConsentData;
}

/** The questions and consent wording, sent by the API so they are kept in one place. */
export interface IntakeForm {
  version: string;
  healthQuestions: Array<{ key: string; label: string; detail?: string }>;
  healthConditions: string[];
  dentalConcerns: string[];
  consents: Array<{ key: ConsentKey; required: boolean; text: string }>;
}

export interface IntakeDraft {
  id: string;
  practiceId: string;
  accessToken?: string;
  expiresAt: string;
  status: IntakeDraftStatus;
  data: IntakeDraftData;
  form: IntakeForm;
  patientId?: string | null;
  submittedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntakeSubmitResult {
  patient: { id: string; firstName: string; lastName: string };
  insurance: { id: string } | null;
  submission: { id: string };
}

/** A signed form as staff read it. Forms sent before the health questions have no `form`. */
export interface SignedIntakeForm {
  id: string;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  data: IntakeDraftData & { form?: IntakeForm; signedAt?: string };
}
