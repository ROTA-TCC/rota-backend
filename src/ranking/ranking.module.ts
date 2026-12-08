import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RankingController } from './controllers/ranking.controller';
import { RankingService } from './services/ranking.service';
import { RankingCacheService } from './services/ranking-cache.service';
import { PointsService } from './services/points.service';
import { PointsRepository } from './repositories/points.repository';
import { RankingRepository } from './repositories/ranking.repository';

@Module({
  imports: [AuthModule],
  controllers: [RankingController],
  providers: [
    RankingService,
    RankingCacheService,
    PointsService,
    PointsRepository,
    RankingRepository,
  ],
  exports: [PointsService],
})
export class RankingModule {}
