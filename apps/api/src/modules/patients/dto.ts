import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const PATIENT_SORTS = ['name', 'age', 'nextAppointment', 'lastVisit'] as const;
export type PatientSort = (typeof PATIENT_SORTS)[number];

export class ListPatientsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(PATIENT_SORTS)
  sort: PatientSort = 'name';

  @IsOptional()
  @IsIn(['asc', 'desc'])
  direction: 'asc' | 'desc' = 'asc';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset: number = 0;
}

/** Contact details shared by create and update. An empty value clears the field. */
export class PatientContactDto {
  @IsOptional()
  @ValidateIf((dto: PatientContactDto) => dto.email !== '')
  @IsEmail()
  @MaxLength(254)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  addressStreet?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  addressCity?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  addressProvince?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  addressPostalCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  addressCountry?: string | null;
}

export class CreatePatientDto extends PatientContactDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth?: string | null;

  @IsOptional()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone?: string | null;

  @IsOptional()
  @IsIn(['new', 'existing'])
  patientType?: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other', 'prefer_not_to_say'])
  gender?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  emergencyContactName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  emergencyContactRelationship?: string | null;

  @IsOptional()
  @Matches(/^\+[1-9]\d{7,14}$/)
  emergencyContactPhone?: string | null;
}

export class UpdatePatientDto extends PatientContactDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth?: string | null;

  @IsOptional()
  @Matches(/^\+[1-9]\d{7,14}$/)
  phone?: string | null;

  @IsOptional()
  @IsIn(['new', 'existing'])
  patientType?: string;

  @IsOptional()
  @IsIn(['male', 'female', 'other', 'prefer_not_to_say'])
  gender?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  emergencyContactName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  emergencyContactRelationship?: string | null;

  @IsOptional()
  @Matches(/^\+[1-9]\d{7,14}$/)
  emergencyContactPhone?: string | null;
}
