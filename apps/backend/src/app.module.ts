import { Module } from '@nestjs/common';
import { ConfigurationModule } from './config/configuration.module';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './health/health.module';
import { AuditModule } from './audit/audit.module';

@Module({ imports: [ConfigurationModule, DatabaseModule, HealthModule, AuditModule] })
export class AppModule {}
