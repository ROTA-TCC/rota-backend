import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { PostsService } from '../services/posts.service';
import {
  MAX_POST_IMAGES,
  PostImagesService,
  type UploadedPostImage,
} from '../services/post-images.service';
import {
  MAX_POST_VIDEO_BYTES,
  MAX_POST_VIDEOS,
  PostVideosService,
  type UploadedPostVideo,
} from '../services/post-videos.service';
import { CreatePostDto } from '../dtos/create-post.dto';
import { UpdatePostDto } from '../dtos/update-post.dto';
import { CreateCommentDto } from '../dtos/create-comment.dto';
import { CommentQueryDto } from '../dtos/comment-query.dto';
import { PaginationDto } from '../dtos/pagination.dto';

@ApiTags('Publicações')
@ApiBearerAuth()
@Controller('posts')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class PostsController {
  constructor(
    private readonly postsService: PostsService,
    private readonly postImagesService: PostImagesService,
    private readonly postVideosService: PostVideosService,
  ) {}

  @Post('images')
  @ApiOperation({
    summary: 'Envia imagens da publicação (multipart/form-data, campo "files")',
    description: `Envie até ${MAX_POST_IMAGES} imagens (JPG, PNG, WEBP ou GIF, máx. 5 MB cada). Use as URLs retornadas em imageUrls ao criar/editar o post.`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
      required: ['files'],
    },
  })
  @UseInterceptors(
    FilesInterceptor('files', MAX_POST_IMAGES, {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadImages(@UploadedFiles() files: UploadedPostImage[]) {
    return this.postImagesService.upload(files);
  }

  @Post('videos')
  @ApiOperation({
    summary: 'Envia vídeos da publicação (multipart/form-data, campo "files")',
    description: `Envie até ${MAX_POST_VIDEOS} vídeos (MP4, MOV, WEBM ou M4V, máx. 50 MB cada). Use as URLs retornadas em videoUrls ao criar/editar o post.`,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
      required: ['files'],
    },
  })
  @UseInterceptors(
    FilesInterceptor('files', MAX_POST_VIDEOS, {
      limits: { fileSize: MAX_POST_VIDEO_BYTES },
    }),
  )
  uploadVideos(@UploadedFiles() files: UploadedPostVideo[]) {
    return this.postVideosService.upload(files);
  }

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
  @ApiOperation({ summary: 'Listar comentários da publicação' })
  listComments(
    @UserId() viewerId: string,
    @Param('postId') postId: string,
    @Query() query: CommentQueryDto,
  ) {
    return this.postsService.listComments(viewerId, postId, query);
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
