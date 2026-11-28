import {
  Controller,
  Get,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { FeedService } from '../services/feed.service';
import { FeedQueryDto } from '../dtos/feed-query.dto';

@ApiTags('Feed')
@ApiBearerAuth()
@Controller('feed')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class FeedController {
  constructor(private readonly feedService: FeedService) {}

  @Get()
  @ApiOperation({
    summary: 'Feed estilo Strava',
    description:
      'Cards cronológicos com atleta, atividade (distância, ritmo, tempo, calories e rota), curtidas, comentários e salvos. Escopo: all, following ou mine.',
  })
  getFeed(@UserId() viewerId: string, @Query() query: FeedQueryDto) {
    return this.feedService.getFeed(viewerId, query);
  }
}
