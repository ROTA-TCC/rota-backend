import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationDto } from '../../social/dtos/pagination.dto';

export const RANKING_PERIODS = ['week', 'month', 'year', 'all'] as const;
export type RankingPeriod = (typeof RANKING_PERIODS)[number];

/** Janela usada para calcular a variação de posição (avançou/perdeu). */
export const RANKING_COMPARISONS = ['day', 'week', 'month', 'period'] as const;
export type RankingComparison = (typeof RANKING_COMPARISONS)[number];

/** Filtros do ranking alinhados às categorias exibidas no app. */
export const RANKING_CATEGORIES = ['all', 'friends', 'age', 'gender'] as const;
export type RankingCategory = (typeof RANKING_CATEGORIES)[number];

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

  @IsOptional()
  @IsIn(RANKING_COMPARISONS)
  compare?: RankingComparison = 'week';

  @IsOptional()
  @IsIn(RANKING_CATEGORIES)
  category?: RankingCategory = 'all';

  @IsOptional()
  @IsString()
  @MaxLength(50)
  search?: string;

  /** Quando informado, restringe o ranking aos membros deste clube. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  clubId?: string;
}

export class RankingChangesQueryDto extends RankingQueryDto {
  @IsOptional()
  @IsIn(RANKING_COMPARISONS)
  compare?: RankingComparison = 'period';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 5;
}

export class RankingEvolutionQueryDto extends RankingQueryDto {
  @IsOptional()
  @IsIn(HISTORY_RANGES)
  history?: HistoryRange = '4w';
}
