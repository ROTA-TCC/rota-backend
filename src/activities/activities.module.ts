import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { RankingModule } from '../ranking/ranking.module';
import { ActivitiesController } from './controllers/activities.controller';
import { GoalsController } from './controllers/goals.controller';
import { ActivitiesService } from './services/activities.service';
import { ActivitiesRepository } from './repositories/activities.repository';

@Module({
  imports: [AuthModule, RankingModule],
  controllers: [ActivitiesController, GoalsController],
  providers: [ActivitiesService, ActivitiesRepository],
  exports: [ActivitiesService],
})
export class ActivitiesModule {}
