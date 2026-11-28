import { Module } from '@nestjs/common';
import { ProfileController } from './controllers/profile.controller';
import { ProfileService } from './services/profile.service';
import { ProfileRepository } from './repositories/profile.repository';
import { UpdateProfileUseCase } from './use-cases/update-profile.use-case';
import { AvatarService } from './services/avatar.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [AuthModule],
  controllers: [ProfileController],
  providers: [
    ProfileService,
    ProfileRepository,
    UpdateProfileUseCase,
    AvatarService,
  ],
  exports: [ProfileRepository, ProfileService, AvatarService],
})
export class ProfileModule {}
