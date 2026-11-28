import { IsIn, IsOptional } from 'class-validator';
import { PaginationDto } from './pagination.dto';

export const FEED_SCOPES = ['all', 'following', 'mine'] as const;
export type FeedScope = (typeof FEED_SCOPES)[number];

export class FeedQueryDto extends PaginationDto {
  /** `following` exibe apenas publicações de perfis seguidos; `mine`, as próprias. */
  @IsOptional()
  @IsIn(FEED_SCOPES)
  scope?: FeedScope = 'all';
}
