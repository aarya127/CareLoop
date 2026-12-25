import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class WorkingHoursDto {
  /** 0 = Sunday, as in ProviderSchedule. */
  @IsInt() @Min(0) @Max(6) dayOfWeek!: number;
  /** Minutes after midnight, clinic time. */
  @IsInt() @Min(0) @Max(1439) startMin!: number;
  @IsInt() @Min(1) @Max(1440) endMin!: number;
}

export class SaveProviderDto {
  @IsString()
  @Matches(/\S/, { message: 'name is required' })
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  specialty?: string;

  @IsBoolean()
  isActive!: boolean;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => WorkingHoursDto)
  hours!: WorkingHoursDto[];
}
