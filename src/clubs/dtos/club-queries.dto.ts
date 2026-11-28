import { IsIn, IsOptional } from 'class-validator';
import { PaginationDto } from '../../social/dtos/pagination.dto';

export class EventsQueryDto extends PaginationDto {
  @IsOptional()
  @IsIn(['upcoming', 'past', 'all'])
  status?: 'upcoming' | 'past' | 'all' = 'upcoming';
}

export class LeaderboardQueryDto extends PaginationDto {
  @IsOptional()
  @IsIn(['week', 'month', 'all'])
  period?: 'week' | 'month' | 'all' = 'week';
}
