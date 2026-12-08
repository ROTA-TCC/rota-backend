import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { NotificationsRepository } from './notifications.repository';
import { NotificationListener } from './notification.listener';
import { PushChannel } from './channels/push.channel';
import { NotificationsProcessor } from './queues/notifications.processor';
import { NOTIFICATIONS_QUEUE } from './notification.types';

@Module({
  imports: [BullModule.registerQueue({ name: NOTIFICATIONS_QUEUE })],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    NotificationsRepository,
    NotificationListener,
    PushChannel,
    NotificationsProcessor,
  ],
  exports: [NotificationsService, NotificationsRepository],
})
export class NotificationsModule {}
