import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { UserId } from '../../auth/decorators/user-id.decorator';
import { TransformInterceptor } from '../../common/interceptors/transform.interceptor';
import { FollowsService } from '../services/follows.service';
import { PostsService } from '../services/posts.service';
import { ProfileViewService } from '../services/profile-view.service';
import { PaginationDto } from '../dtos/pagination.dto';

@ApiTags('Perfis sociais')
@ApiBearerAuth()
@Controller('profiles')
@UseGuards(JwtAuthGuard)
@UseInterceptors(TransformInterceptor)
export class ProfilesController {
  constructor(
    private readonly profileViewService: ProfileViewService,
    private readonly followsService: FollowsService,
    private readonly postsService: PostsService,
  ) {}

  @Get(':userId')
  @ApiOperation({ summary: 'Perfil público com estatísticas' })
  getProfile(@UserId() viewerId: string, @Param('userId') userId: string) {
    return this.profileViewService.getPublicProfile(viewerId, userId);
  }

  @Get(':userId/posts')
  @ApiOperation({ summary: 'Publicações de um perfil' })
  listPosts(
    @UserId() viewerId: string,
    @Param('userId') userId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.postsService.listByAuthor(viewerId, userId, pagination);
  }

  @Post(':userId/follow')
  @ApiOperation({ summary: 'Seguir/deixar de seguir um perfil' })
  toggleFollow(@UserId() followerId: string, @Param('userId') userId: string) {
    return this.followsService.toggle(followerId, userId);
  }

  @Delete(':userId/follow')
  unfollow(@UserId() followerId: string, @Param('userId') userId: string) {
    return this.followsService.unfollow(followerId, userId);
  }

  @Get(':userId/followers')
  listFollowers(
    @Param('userId') userId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.followsService.listFollowers(userId, pagination);
  }

  @Get(':userId/following')
  listFollowing(
    @Param('userId') userId: string,
    @Query() pagination: PaginationDto,
  ) {
    return this.followsService.listFollowing(userId, pagination);
  }
}
