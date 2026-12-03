import {
  Body,
  Controller,
  Delete,
  Param,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { PostsService } from '../services/posts.service';
import { UpdateCommentDto } from '../dtos/update-comment.dto';

@ApiTags('Comentários')
@ApiBearerAuth()
@Controller('comments')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class CommentsController {
  constructor(private readonly postsService: PostsService) {}

  @Patch(':commentId')
  @ApiOperation({ summary: 'Editar o próprio comentário' })
  update(
    @UserId() userId: string,
    @Param('commentId') commentId: string,
    @Body() dto: UpdateCommentDto,
  ) {
    return this.postsService.updateComment(userId, commentId, dto);
  }

  @Delete(':commentId')
  @ApiOperation({ summary: 'Excluir o próprio comentário' })
  remove(@UserId() userId: string, @Param('commentId') commentId: string) {
    return this.postsService.removeComment(userId, commentId);
  }

  @Post(':commentId/like')
  @ApiOperation({ summary: 'Curtir/descurtir um comentário' })
  toggleLike(
    @UserId() userId: string,
    @Param('commentId') commentId: string,
  ) {
    return this.postsService.toggleCommentLike(userId, commentId);
  }

  @Delete(':commentId/like')
  @ApiOperation({ summary: 'Remover a curtida de um comentário' })
  unlike(@UserId() userId: string, @Param('commentId') commentId: string) {
    return this.postsService.unlikeComment(userId, commentId);
  }
}
