import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { DENTAL_CONCERNS, HEALTH_CONDITIONS, HEALTH_QUESTIONS } from '../intake-form';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isFilled = (_object: unknown, value: unknown) => value !== undefined && value !== '';

export class AddressData {
  @IsOptional() @IsString() @MaxLength(200) street?: string;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @IsString() @MaxLength(100) state?: string;
  @IsOptional() @IsString() @MaxLength(20) zip?: string;
}

export class EmergencyContactData {
  @IsOptional() @IsString() @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(80) relationship?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
}

export class DemographicsData {
  @IsOptional() @IsString() @MaxLength(100) firstName?: string;
  @IsOptional() @IsString() @MaxLength(100) lastName?: string;
  @IsOptional() @Matches(DAY) dateOfBirth?: string;

  @ValidateIf(isFilled)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsOptional() @IsString() @MaxLength(40) phone?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressData)
  address?: AddressData;

  @IsOptional() @IsString() @MaxLength(100) preferredName?: string;
  @IsOptional() @IsIn(['male', 'female', 'other', 'prefer_not_to_say']) gender?: string;
  @IsOptional() @IsIn(['phone', 'text', 'email']) preferredContact?: string;
  @IsOptional() @IsString() @MaxLength(150) referredBy?: string;

  /** 'other' when a parent, guardian or substitute decision-maker fills in the form. */
  @IsOptional() @IsIn(['self', 'other']) filledBy?: 'self' | 'other';

  @IsOptional()
  @ValidateNested()
  @Type(() => EmergencyContactData)
  guardian?: EmergencyContactData;
}

export class InsuranceData {
  @IsOptional() @IsString() @MaxLength(150) payerName?: string;
  @IsOptional() @IsString() @MaxLength(150) planName?: string;
  @IsOptional() @IsString() @MaxLength(200) memberId?: string;
  @IsOptional() @IsString() @MaxLength(200) groupNumber?: string;

  /** Whose plan it is; the details below are needed when it is not the patient's own. */
  @IsOptional() @IsIn(['self', 'other']) subscriber?: 'self' | 'other';
  @IsOptional() @IsString() @MaxLength(150) subscriberName?: string;
  @IsOptional() @IsString() @MaxLength(80) subscriberRelationship?: string;
  @ValidateIf(isFilled) @Matches(DAY) subscriberDateOfBirth?: string;
}

export class PaymentData {
  @IsOptional() @IsIn(['self', 'other']) responsible?: 'self' | 'other';
  @IsOptional() @IsString() @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
}

export class PhysicianData {
  @IsOptional() @IsString() @MaxLength(150) name?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
  @IsOptional() @IsBoolean() none?: boolean;
  @IsOptional() @IsString() @MaxLength(500) specialists?: string;
  @IsOptional() @IsString() @MaxLength(60) lastCheckup?: string;
}

export class HealthAnswerData {
  @IsIn(HEALTH_QUESTIONS.map((q) => q.key)) key!: string;
  @IsIn(['yes', 'no', 'unsure']) answer!: 'yes' | 'no' | 'unsure';
  @IsOptional() @IsString() @MaxLength(1000) details?: string;
}

export class MedicationData {
  @IsString() @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(200) dose?: string;
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}

export class AllergyData {
  @IsString() @MaxLength(200) allergen!: string;
  @IsOptional() @IsString() @MaxLength(300) reaction?: string;
  /** It made breathing hard or needed emergency care. */
  @IsOptional() @IsBoolean() emergency?: boolean;
}

export class HealthData {
  @IsOptional() @ValidateNested() @Type(() => PhysicianData) physician?: PhysicianData;

  @IsOptional() @IsIn(['yes', 'no']) takesMedications?: 'yes' | 'no';
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => MedicationData)
  medications?: MedicationData[];

  @IsOptional() @IsIn(['yes', 'no']) hasAllergies?: 'yes' | 'no';
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(40)
  @ValidateNested({ each: true })
  @Type(() => AllergyData)
  allergies?: AllergyData[];

  @IsOptional() @IsArray() @IsIn(HEALTH_CONDITIONS, { each: true }) conditions?: string[];
  /** Ticked to say "none of these", so a skipped list is never read as a clean one. */
  @IsOptional() @IsBoolean() noConditions?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(HEALTH_QUESTIONS.length)
  @ValidateNested({ each: true })
  @Type(() => HealthAnswerData)
  answers?: HealthAnswerData[];
}

export class DentalData {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
  @IsOptional() @IsString() @MaxLength(60) lastVisit?: string;
  @IsOptional() @IsString() @MaxLength(60) lastXrays?: string;
  @IsOptional() @IsString() @MaxLength(150) previousDentist?: string;
  @IsOptional() @IsArray() @IsIn(DENTAL_CONCERNS, { each: true }) concerns?: string[];
}

export class ConsentData {
  @IsOptional() @IsBoolean() accurate?: boolean;
  @IsOptional() @IsBoolean() privacy?: boolean;
  @IsOptional() @IsBoolean() fees?: boolean;
  @IsOptional() @IsBoolean() insurance?: boolean;
  @IsOptional() @IsBoolean() reminders?: boolean;
  @IsOptional() @IsString() @MaxLength(200) signedName?: string;
}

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

export class CreateDraftFromLinkDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4096)
  linkToken!: string;
}

export class CreateDraftDto {
  practiceId!: string;
}

export class UpdateDraftDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => DemographicsData)
  demographics?: DemographicsData;

  @IsOptional()
  @ValidateNested()
  @Type(() => EmergencyContactData)
  emergencyContact?: EmergencyContactData;

  @IsOptional()
  @ValidateNested()
  @Type(() => InsuranceData)
  insurance?: InsuranceData;

  @IsOptional()
  @ValidateNested()
  @Type(() => InsuranceData)
  secondInsurance?: InsuranceData;

  @IsOptional() @ValidateNested() @Type(() => HealthData) health?: HealthData;
  @IsOptional() @ValidateNested() @Type(() => DentalData) dental?: DentalData;
  @IsOptional() @ValidateNested() @Type(() => PaymentData) payment?: PaymentData;
  @IsOptional() @ValidateNested() @Type(() => ConsentData) consent?: ConsentData;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  notes?: string;
}
