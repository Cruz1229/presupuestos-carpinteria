import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  health() {
    return { status: 'ok', service: 'api' };
  }

  @Get('db')
  async databaseHealth() {
    try {
      await this.database.ping();
      return { status: 'ok', service: 'postgresql' };
    } catch {
      throw new ServiceUnavailableException({
        status: 'unavailable',
        service: 'postgresql',
      });
    }
  }
}
