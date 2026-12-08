import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { CreateStoryDto } from '../dtos/create-story.dto';
import { StoriesService } from '../services/stories.service';
import {
  PostImagesService,
  type UploadedPostImage,
} from '../services/post-images.service';

@ApiTags('Stories')
@ApiBearerAuth()
@Controller('stories')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class StoriesController {
  constructor(
    private readonly storiesService: StoriesService,
    private readonly postImagesService: PostImagesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lista stories ativos (últimas 24h), agrupados por usuário',
  })
  list(@UserId() viewerId: string) {
    return this.storiesService.listForViewer(viewerId);
  }

  @Post()
  @ApiOperation({ summary: 'Publica um story (imagem + legenda opcional)' })
  create(@UserId() userId: string, @Body() dto: CreateStoryDto) {
    return this.storiesService.create(userId, dto);
  }

  @Post('images')
  @ApiOperation({
    summary: 'Envia mídia de story (multipart/form-data, campo "files")',
    description: `Envie 1 imagem (JPG, PNG, WEBP, GIF, máx. 5 MB) ou vídeo (MP4, MOV, WEBM, máx. 30 MB). Use a URL retornada em imageUrl ao criar o story.`,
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
    FilesInterceptor('files', 1, {
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  uploadImages(@UploadedFiles() files: UploadedPostImage[]) {
    return this.postImagesService.upload(files);
  }

  @Post(':storyId/view')
  @ApiOperation({ summary: 'Marca um story como visto' })
  markViewed(@UserId() viewerId: string, @Param('storyId') storyId: string) {
    return this.storiesService.markViewed(viewerId, storyId);
  }

  @Delete(':storyId')
  @ApiOperation({ summary: 'Exclui o próprio story' })
  remove(@UserId() userId: string, @Param('storyId') storyId: string) {
    return this.storiesService.remove(userId, storyId);
  }
}
