import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  Max,
  Min,
} from 'class-validator';

export const GOAL_SCOPES = ['ALL', 'RUN', 'BIKE'] as const;
export const GOAL_PERIODS = ['WEEK', 'MONTH'] as const;

export class CreateGoalDto {
  @IsOptional()
  @IsIn(GOAL_SCOPES)
  scope: (typeof GOAL_SCOPES)[number] = 'ALL';

  @IsOptional()
  @IsIn(GOAL_PERIODS)
  period: (typeof GOAL_PERIODS)[number] = 'MONTH';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  targetWorkouts: number;

  @IsOptional()
  @IsDateString()
  startsAt?: string;

  @IsOptional()
  @IsDateString()
  endsAt?: string;
}

export class GoalQueryDto {
  @IsOptional()
  @IsIn(GOAL_SCOPES)
  scope?: (typeof GOAL_SCOPES)[number] = 'ALL';

  @IsOptional()
  @IsIn(GOAL_PERIODS)
  period?: (typeof GOAL_PERIODS)[number] = 'MONTH';
}
