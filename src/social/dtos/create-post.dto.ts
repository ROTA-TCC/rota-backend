import { IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePostDto {
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  content?: string;

  /** Id de uma corrida já registrada; gera um card de atividade no feed. */
  @IsOptional()
  @IsString()
  runId?: string;
}
