import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { DATE_FORMATS, MAX_IMPORT_ROWS, type DateFormat } from './patient-import';

export class PreviewPatientImportDto {
  /** The spreadsheet, saved as CSV. The API's 1 MB request limit is what caps its size. */
  @IsString()
  @MinLength(1)
  @MaxLength(1_000_000)
  csv!: string;

  /** How dates are written in the file. Never guessed: 03/04 could be March or April. */
  @IsIn(DATE_FORMATS)
  dateFormat!: DateFormat;
}

export class SavePatientImportDto extends PreviewPatientImportDto {
  /** Spreadsheet row numbers of possible duplicates that staff chose to import anyway. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_IMPORT_ROWS)
  @IsInt({ each: true })
  @Min(2, { each: true })
  includeDuplicateRows: number[] = [];

  /** How many patients the preview said would be added. Saving stops if that has changed. */
  @IsInt()
  @Min(1)
  expectedCount!: number;
}
