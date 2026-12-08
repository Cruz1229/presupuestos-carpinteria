import { Controller, Get, Query, ServiceUnavailableException } from '@nestjs/common';
import { StrictObjectPipe } from '../common/validation/strict-object.pipe';
import { DatabaseService } from '../database/database.service';

@Controller('health')
export class HealthController {
  constructor(private readonly database: DatabaseService) {}

  @Get()
  health(@Query(new StrictObjectPipe({})) _query: unknown) {
    return { status: 'ok', service: 'api' };
  }

  @Get('db')
  async databaseHealth(@Query(new StrictObjectPipe({})) _query: unknown) {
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
