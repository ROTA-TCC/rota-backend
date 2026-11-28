import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateClubPostDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  /** Corrida própria do autor; gera um card de atividade no feed do clube. */
  @IsOptional()
  @IsString()
  runId?: string;
}
