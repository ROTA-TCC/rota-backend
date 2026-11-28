import { Injectable } from '@nestjs/common';
import { UpdateProfileUseCase } from '../use-cases/update-profile.use-case';
import { UpdateProfileDto } from '../dtos/update-profile.dto';
import { ProfileRepository } from '../repositories/profile.repository';

@Injectable()
export class ProfileService {
  constructor(
    private readonly updateProfileUseCase: UpdateProfileUseCase,
    private readonly repository: ProfileRepository,
  ) {}

  async updateProfile(userId: string, data: UpdateProfileDto) {
    return this.updateProfileUseCase.execute(userId, data);
  }

  /** Exclusão em cascata de sessões, posts, curtidas, comentários e salvos. */
  async deleteAccount(userId: string) {
    const deleted = await this.repository.deleteUser(userId);
    return { deleted, userId };
  }
}
