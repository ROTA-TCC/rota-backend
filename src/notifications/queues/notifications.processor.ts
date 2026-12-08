import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { PushChannel } from '../channels/push.channel';
import { NOTIFICATIONS_QUEUE, DeliveryJob } from '../notification.types';

@Processor(NOTIFICATIONS_QUEUE)
export class NotificationsProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(private readonly pushChannel: PushChannel) {
    super();
  }

  async process(job: Job<DeliveryJob>): Promise<void> {
    try {
      if (job.name === 'push') {
        await this.pushChannel.send(job.data);
      }
    } catch (err) {
      this.logger.error(
        `Job ${job.id} (${job.name}) falhou: ${(err as Error)?.message}`,
      );
      throw err; // BullMQ retry/backoff
    }
  }
}
