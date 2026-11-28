import {
  Controller,
  Delete,
  Get,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { FeedService } from '../services/feed.service';
import { PostsService } from '../services/posts.service';
import { PaginationDto } from '../dtos/pagination.dto';

@ApiTags('Salvos')
@ApiBearerAuth()
@Controller('saved')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class SavedController {
  constructor(
    private readonly feedService: FeedService,
    private readonly postsService: PostsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Listar publicações salvas no formato do feed' })
  list(@UserId() viewerId: string, @Query() pagination: PaginationDto) {
    return this.feedService.getSaved(viewerId, pagination);
  }

  @Delete(':postId')
  @ApiOperation({ summary: 'Remover uma publicação dos salvos' })
  remove(@UserId() viewerId: string, @Param('postId') postId: string) {
    return this.postsService.unsave(viewerId, postId);
  }
}
