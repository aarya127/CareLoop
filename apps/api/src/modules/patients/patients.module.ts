import { Module } from '@nestjs/common';
import { PatientsController } from './patients.controller';
import { PatientsService } from './patients.service';
import { PatientsImportController } from './patients-import.controller';
import { PatientsImportService } from './patients-import.service';
import { PatientsRepository } from './patients.repository';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [AuditModule],
  controllers: [PatientsImportController, PatientsController],
  providers: [PatientsService, PatientsImportService, PatientsRepository],
  exports: [PatientsService],
})
export class PatientsModule {}
