import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigurationService } from './config/configuration.service';
import { configureHttp } from './common/http/configure-http';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { abortOnError: false, logger: false });
  configureHttp(app);
  app.enableShutdownHooks();
  try {
    await app.listen(app.get(ConfigurationService).values.port, '127.0.0.1');
  } catch (error) {
    await app.close();
    throw error;
  }
}
void bootstrap().catch(() => {
  console.error('No fue posible iniciar la API. Revisa la configuración local y el puerto.');
  process.exitCode = 1;
});
