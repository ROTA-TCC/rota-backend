import './env-loader.js';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { getUploadsRoot } from './common/storage/uploads.storage';

// Polyfill necessário: JSON.stringify lança TypeError nativo ao serializar BigInt
Object.defineProperty(BigInt.prototype, 'toJSON', {
  configurable: true,
  enumerable: true,
  writable: true,
  value(this: bigint) {
    return this.toString();
  },
});

async function bootstrap() {
  // O Sentry exige interceptar os módulos nativos do Node.js antes da criação da instância do Nest
  if (process.env.ENABLE_SENTRY === 'true') {
    await import('./instrument.js');
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
    bufferLogs: true,
  });

  // Fotos de perfil e imagens de publicações enviadas pela API.
  // Os nomes são UUIDs imutáveis, então o cliente pode cachear por muito tempo.
  app.useStaticAssets(getUploadsRoot(), {
    prefix: '/uploads/',
    maxAge: '365d',
    immutable: true,
    index: false,
  });

  // Assets empacotados (ex.: imagens padrão de clube servidas quando não há imagem).
  app.useStaticAssets(resolve(process.cwd(), 'assets'), {
    prefix: '/assets/',
    maxAge: '365d',
    immutable: true,
    index: false,
  });

  const logger = app.get(Logger);
  app.useLogger(logger);

  // Relaxamento pontual da CSP do Helmet para impedir o bloqueio de scripts inline do Swagger UI
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: [`'self'`],
          styleSrc: [`'self'`, `'unsafe-inline'`],
          imgSrc: [`'self'`, 'data:', 'validator.swagger.io'],
          scriptSrc: [`'self'`, `'unsafe-inline'`, 'https:'],
          frameSrc: [
            `'self'`,
            'https://www.google.com',
            'https://maps.google.com',
            'about:blank',
          ],
        },
      },
    }),
  );

  app.use(cookieParser());

  const allowedOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((url) => url.trim())
    : true;

  app.enableCors({
    credentials: true,
    origin: allowedOrigins,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Plataforma Backend API')
    .setDescription(
      `
      API de Autenticação e Gerenciamento de Segurança.
      
      ### Regras de Negócio:
      * **Autenticação**: Suporta JWT via Header (Bearer) e Refresh Token via HttpOnly Cookie.
      * **Segurança**: Detecção de novos dispositivos e 2FA obrigatório para logins suspeitos.
      * **Sessões**: Controle total sobre sessões ativas com possibilidade de revogação remota.
    `,
    )
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Insira o Access Token obtido no login.',
    })
    .addCookieAuth('refreshToken', {
      type: 'apiKey',
      in: 'cookie',
      name: 'refreshToken',
      description: 'Refresh Token enviado automaticamente via cookie.',
    })
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    swaggerOptions: {
      persistAuthorization: true,
      filter: true,
      displayRequestDuration: true,
    },
    customSiteTitle: 'Documentação API - Backend',
  });

  const port = process.env.PORT || 3000;
  await app.listen(port, '0.0.0.0');

  logger.log(`Application is running on: http://localhost:${port}`);
}

void bootstrap();
