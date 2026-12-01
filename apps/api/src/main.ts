import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { APP_CONFIG, type AppConfig } from './config/app-config.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get<AppConfig>(APP_CONFIG);

  app.setGlobalPrefix('api');
  app.enableCors({ origin: config.corsOrigin });

  await app.listen(config.port);
  console.log(`API is running on http://localhost:${config.port}/api`);
}

await bootstrap();
