import { IsIn, IsOptional } from 'class-validator';
import { PaginationDto } from './pagination.dto';

export const COMMENT_SORTS = ['relevant', 'newest'] as const;
export type CommentSort = (typeof COMMENT_SORTS)[number];

export class CommentQueryDto extends PaginationDto {
  @IsOptional()
  @IsIn(COMMENT_SORTS)
  sort?: CommentSort = 'relevant';
}
