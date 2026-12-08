import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Header,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { CreateRunDto } from '../dtos/create-run.dto';
import { CreateRunUseCase } from '../use-cases/create-run.use-case';
import { GetRunDetailsUseCase } from '../use-cases/get-run-details.use-case';
import { GetRunFlyoverUseCase } from '../flyover/get-run-flyover.use-case';

const FLYOVER_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://unpkg.com",
  "style-src 'self' 'unsafe-inline' https://unpkg.com https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https:",
  "worker-src 'self' blob:",
  "child-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

@Controller('runs')
@UseGuards(JwtAuthGuard)
export class RunsController {
  constructor(
    private readonly createRunUseCase: CreateRunUseCase,
    private readonly getRunDetailsUseCase: GetRunDetailsUseCase,
    private readonly getRunFlyoverUseCase: GetRunFlyoverUseCase,
  ) {}

  @Post()
  async create(@UserId() userId: string, @Body() dto: CreateRunDto) {
    const run = await this.createRunUseCase.execute(userId, dto);
    return {
      success: true,
      message: 'Corrida salva com sucesso!',
      data: run,
    };
  }

  @Get(':id')
  async findOne(@UserId() userId: string, @Param('id') runId: string) {
    const data = await this.getRunDetailsUseCase.execute(userId, runId);
    return {
      success: true,
      message: 'Detalhes da atividade',
      data,
    };
  }

  @Get(':id/flyover')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'private, no-store, max-age=0')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', FLYOVER_CONTENT_SECURITY_POLICY)
  async flyover(@UserId() userId: string, @Param('id') runId: string) {
    return this.getRunFlyoverUseCase.execute(userId, runId);
  }
}
