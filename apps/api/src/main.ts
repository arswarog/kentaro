import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? 'http://localhost:4200',
  });

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`API is running on http://localhost:${port}/api`);
}

await bootstrap();
