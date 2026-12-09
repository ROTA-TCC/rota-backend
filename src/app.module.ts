import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import * as path from 'path';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { SentryModule } from '@sentry/nestjs/setup';
import { LoggerModule } from 'nestjs-pino';
import { CacheModule } from '@nestjs/cache-manager';
import * as redisStore from 'cache-manager-redis-store';
import { AuthModule } from './auth/auth.module';
import { DrizzleModule } from './drizzle/drizzle.module';
import { PaymentModule } from './payment/payment.module';
import { ProfileModule } from './profile/profile.module';
import { RunsModule } from './runs/runs.module';
import { ActivitiesModule } from './activities/activities.module';
import { SocialModule } from './social/social.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SettingsModule } from './settings/settings.module';
import { ClubsModule } from './clubs/clubs.module';
import { RankingModule } from './ranking/ranking.module';
import { AchievementsModule } from './achievements/achievements.module';
import { RoutePoisModule } from './route-pois/route-pois.module';
import { PlannedRoutesModule } from './planned-routes/planned-routes.module';
import { MapOverlaysModule } from './map-overlays/map-overlays.module';
import { HealthModule } from './health/health.module';
import { LocationSharingModule } from './location-sharing/location-sharing.module';
import { SecurityModule } from './security/security.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: path.resolve(process.cwd(), '.env'),
    }),
    SentryModule.forRoot(),
    EventEmitterModule.forRoot(),
    CacheModule.registerAsync({
      isGlobal: true,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redisUrl = configService.get<string>('REDIS_URL');
        const useLocal = configService.get<string>('REDIS_USE_LOCAL');

        if (redisUrl && useLocal !== 'true') {
          // cache-manager-redis-store aceita url via host/port parseados
          try {
            const parsed = new URL(redisUrl);
            return {
              store: redisStore,
              host: parsed.hostname,
              port: Number(parsed.port) || 6379,
              password: parsed.password || undefined,
              username: parsed.username || undefined,
              ttl: 600,
              ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
            } as any;
          } catch {
            // fallback
          }
        }

        return {
          store: redisStore,
          host: configService.get('REDIS_HOST', 'localhost'),
          port: configService.get('REDIS_PORT', 6379),
          ttl: 600, // 10 minutos
        };
      },
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        transport:
          process.env.NODE_ENV !== 'production'
            ? { target: 'pino-pretty', options: { colorize: true } }
            : undefined,
        genReqId: (req) => req.headers['x-request-id'] || req.id,
        quietReqLogger: true,
      },
    }),
    HealthModule,
    SecurityModule,
    AuthModule,
    DrizzleModule,
    PaymentModule,
    ProfileModule,
    RunsModule,
    ActivitiesModule,
    SocialModule,
    NotificationsModule,
    SettingsModule,
    ClubsModule,
    RankingModule,
    AchievementsModule,
    RoutePoisModule,
    PlannedRoutesModule,
    MapOverlaysModule,
    LocationSharingModule,
  ],
  providers: [
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
