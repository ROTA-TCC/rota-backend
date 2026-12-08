import { Module } from '@nestjs/common';
import { RunsController } from './controllers/runs.controller';
import { RunsRepository } from './repositories/runs.repository';
import { CreateRunUseCase } from './use-cases/create-run.use-case';
import { GetRunDetailsUseCase } from './use-cases/get-run-details.use-case';
import { GetRunFlyoverUseCase } from './flyover/get-run-flyover.use-case';
import { RankingModule } from '../ranking/ranking.module';
import { SocialModule } from '../social/social.module';

@Module({
  imports: [RankingModule, SocialModule],
  controllers: [RunsController],
  providers: [
    RunsRepository,
    CreateRunUseCase,
    GetRunDetailsUseCase,
    GetRunFlyoverUseCase,
  ],
})
export class RunsModule {}
