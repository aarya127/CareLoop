import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { RequireRole } from '../../common/guards';
import { MANAGEMENT_ROLES } from '../auth/auth.constants';
import { PreviewPatientImportDto, SavePatientImportDto } from './patients-import.dto';
import { PatientsImportService } from './patients-import.service';

/** Brings a clinic's existing patients in from a spreadsheet: check first, then save. */
@Controller('patients/import')
@RequireRole(...MANAGEMENT_ROLES)
export class PatientsImportController {
  constructor(private readonly importService: PatientsImportService) {}

  @Post('preview')
  @HttpCode(200)
  preview(@Body() dto: PreviewPatientImportDto, @Req() req: any) {
    return this.importService.preview(req.user.practiceId, dto);
  }

  @Post()
  save(@Body() dto: SavePatientImportDto, @Req() req: any) {
    return this.importService.save(req.user.practiceId, dto, req.user.id);
  }
}
