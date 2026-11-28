import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SocialModule } from '../social/social.module';
import { ClubsController } from './controllers/clubs.controller';
import { ClubsService } from './services/clubs.service';
import { ClubsRepository } from './repositories/clubs.repository';

@Module({
  imports: [AuthModule, SocialModule],
  controllers: [ClubsController],
  providers: [ClubsService, ClubsRepository],
  exports: [ClubsService],
})
export class ClubsModule {}
