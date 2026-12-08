import { Injectable } from '@nestjs/common';
import { EntityNotFoundError } from '../../common/domain/errors/entity-not-found.error';
import { ProfileRepository } from '../../profile/repositories/profile.repository';
import { SocialRepository } from '../repositories/social.repository';

interface ProfileRow {
  peso: number | null;
  altura: number | null;
  idade: number | null;
  genero: string | null;
  nivelDificuldade: string | null;
  avatarUrl: string | null;
  bio: string | null;
  fullName: string | null;
  phone: string | null;
  latitude: number | null;
  longitude: number | null;
  hideoutRadius: number | null;
}

interface UserRow {
  id: string;
  alias: string;
  email: string;
  plan: string;
  createdAt: Date;
}

@Injectable()
export class ProfileViewService {
  constructor(
    private readonly repository: SocialRepository,
    private readonly profileRepository: ProfileRepository,
  ) {}

  /** Perfil do usuário autenticado, incluindo dados de contato. */
  async getMe(userId: string) {
    const user = await this.requireUser(userId);
    const profile = await this.profileRepository.findByUserId(userId);
    const stats = await this.repository.getUserStats(userId);

    return {
      user: this.toUser(user, true),
      profile: this.toProfile(profile, true),
      stats,
    };
  }

  /** Perfil público: sem e-mail nem telefone, com estatísticas e relacionamento. */
  async getPublicProfile(viewerId: string, userId: string) {
    const user = await this.requireUser(userId);
    const profile = await this.profileRepository.findByUserId(userId);
    const stats = await this.repository.getUserStats(userId);
    const follow = await this.repository.findFollow(viewerId, userId);

    return {
      user: this.toUser(user),
      profile: this.toProfile(profile),
      stats,
      viewer: {
        isOwnProfile: viewerId === userId,
        isFollowing: Boolean(follow),
      },
    };
  }

  private async requireUser(userId: string) {
    const user = await this.repository.findUserById(userId);
    if (!user) throw new EntityNotFoundError('Usuário não encontrado');
    return user;
  }

  private toUser(user: UserRow, includeContact = false) {
    return {
      id: user.id,
      alias: user.alias,
      plan: user.plan,
      createdAt: user.createdAt,
      ...(includeContact ? { email: user.email } : {}),
    };
  }

  private toProfile(profile: ProfileRow | null, includeContact = false) {
    const base = {
      avatarUrl: profile?.avatarUrl ?? null,
      bio: profile?.bio ?? null,
      peso: profile?.peso ?? null,
      altura: profile?.altura ?? null,
      idade: profile?.idade ?? null,
      nivelDificuldade: profile?.nivelDificuldade ?? null,
      latitude: profile?.latitude ?? null,
      longitude: profile?.longitude ?? null,
      hideoutRadius: profile?.hideoutRadius ?? null,
    };

    return includeContact
      ? {
          ...base,
          genero: profile?.genero ?? null,
          fullName: profile?.fullName ?? null,
          phone: profile?.phone ?? null,
        }
      : base;
  }
}
