import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ProfileModule } from '../profile/profile.module';
import { SocialRepository } from './repositories/social.repository';
import { FeedService } from './services/feed.service';
import { PostsService } from './services/posts.service';
import { PostImagesService } from './services/post-images.service';
import { PostVideosService } from './services/post-videos.service';
import { FollowsService } from './services/follows.service';
import { ProfileViewService } from './services/profile-view.service';
import { StoriesRepository } from './repositories/stories.repository';
import { StoriesService } from './services/stories.service';
import { PostsController } from './controllers/posts.controller';
import { CommentsController } from './controllers/comments.controller';
import { FeedController } from './controllers/feed.controller';
import { SavedController } from './controllers/saved.controller';
import { ProfilesController } from './controllers/profiles.controller';
import { MeController } from './controllers/me.controller';
import { StoriesController } from './controllers/stories.controller';

@Module({
  imports: [AuthModule, ProfileModule],
  controllers: [
    PostsController,
    CommentsController,
    FeedController,
    SavedController,
    ProfilesController,
    MeController,
    StoriesController,
  ],
  providers: [
    SocialRepository,
    FeedService,
    PostsService,
    PostImagesService,
    PostVideosService,
    FollowsService,
    ProfileViewService,
    StoriesRepository,
    StoriesService,
  ],
  exports: [
    SocialRepository,
    FeedService,
    PostsService,
    FollowsService,
    StoriesService,
  ],
})
export class SocialModule {}
