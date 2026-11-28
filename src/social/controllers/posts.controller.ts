import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { PostsService } from '../services/posts.service';
import { CreatePostDto } from '../dtos/create-post.dto';
import { UpdatePostDto } from '../dtos/update-post.dto';
import { CreateCommentDto } from '../dtos/create-comment.dto';
import { UpdateCommentDto } from '../dtos/update-comment.dto';
import { PaginationDto } from '../dtos/pagination.dto';

@ApiTags('Publicações')
@ApiBearerAuth()
@Controller('posts')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

  @Post()
  @ApiOperation({
    summary: 'Criar publicação',
    description:
      'Publica um texto, uma corrida ou ambos. A corrida deve pertencer ao usuário.',
  })
  create(@UserId() userId: string, @Body() dto: CreatePostDto) {
    return this.postsService.create(userId, dto);
  }

  @Get(':postId')
  @ApiOkResponse({
    description: 'Publicação com métricas e estado do visitante.',
  })
  getById(@UserId() viewerId: string, @Param('postId') postId: string) {
    return this.postsService.getById(viewerId, postId);
  }

  @Patch(':postId')
  update(
    @UserId() userId: string,
    @Param('postId') postId: string,
    @Body() dto: UpdatePostDto,
  ) {
    return this.postsService.update(userId, postId, dto);
  }

  @Delete(':postId')
  remove(@UserId() userId: string, @Param('postId') postId: string) {
    return this.postsService.remove(userId, postId);
  }

  @Post(':postId/like')
  @ApiOperation({ summary: 'Curtir/descurtir (kudos)' })
  toggleLike(@UserId() userId: string, @Param('postId') postId: string) {
    return this.postsService.toggleLike(userId, postId);
  }

  @Delete(':postId/like')
  unlike(@UserId() userId: string, @Param('postId') postId: string) {
    return this.postsService.unlike(userId, postId);
  }

  @Get(':postId/likes')
  listLikers(
    @Param('postId') postId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.postsService.listLikers(postId, pagination);
  }

  @Post(':postId/comments')
  @ApiOperation({ summary: 'Comentar em uma publicação' })
  createComment(
    @UserId() userId: string,
    @Param('postId') postId: string,
    @Body() dto: CreateCommentDto,
  ) {
    return this.postsService.createComment(userId, postId, dto);
  }

  @Get(':postId/comments')
  listComments(
    @Param('postId') postId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.postsService.listComments(postId, pagination);
  }

  @Post(':postId/save')
  @ApiOperation({ summary: 'Salvar/remover dos salvos' })
  toggleSave(@UserId() userId: string, @Param('postId') postId: string) {
    return this.postsService.toggleSave(userId, postId);
  }

  @Delete(':postId/save')
  unsave(@UserId() userId: string, @Param('postId') postId: string) {
    return this.postsService.unsave(userId, postId);
  }
}
