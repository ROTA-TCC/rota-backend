import { IsIn, IsOptional } from 'class-validator';
import { PaginationDto } from '../../social/dtos/pagination.dto';

export const RANKING_PERIODS = ['week', 'month', 'all'] as const;
export type RankingPeriod = (typeof RANKING_PERIODS)[number];

export const HISTORY_RANGES = ['4w', '3m'] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];

export class RankingQueryDto {
  @IsOptional()
  @IsIn(RANKING_PERIODS)
  period?: RankingPeriod = 'all';
}

export class RankingLeaderboardQueryDto extends PaginationDto {
  @IsOptional()
  @IsIn(RANKING_PERIODS)
  period?: RankingPeriod = 'all';
}

export class RankingEvolutionQueryDto extends RankingQueryDto {
  @IsOptional()
  @IsIn(HISTORY_RANGES)
  history?: HistoryRange = '4w';
}
