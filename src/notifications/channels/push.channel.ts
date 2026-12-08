import { Injectable, Logger } from '@nestjs/common';
import { NotificationsRepository } from '../notifications.repository';
import { DeliveryJob } from '../notification.types';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const CHUNK_SIZE = 100;

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: 'default' | null;
  channelId?: string;
  priority?: 'default' | 'normal' | 'high';
}

interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: { error?: string };
}

/** Entrega push via Expo Push Service (FCM/APNs por trás). */
@Injectable()
export class PushChannel {
  private readonly logger = new Logger(PushChannel.name);

  constructor(private readonly repository: NotificationsRepository) {}

  async send(job: DeliveryJob): Promise<void> {
    const tokens = await this.repository.listPushTokens(job.userId);
    if (tokens.length === 0) return;

    const messages: ExpoPushMessage[] = tokens.map((to) => ({
      to,
      title: job.title,
      body: job.body,
      // Payload mínimo (sem conteúdo sensível).
      data: { type: job.type, notificationId: job.notificationId, ...job.data },
      sound: 'default',
      channelId: 'default',
      priority: 'high',
    }));

    for (let i = 0; i < messages.length; i += CHUNK_SIZE) {
      const chunk = messages.slice(i, i + CHUNK_SIZE);
      await this.dispatch(chunk);
    }

    await this.repository.touchPushTokens(tokens);
  }

  private async dispatch(chunk: ExpoPushMessage[]): Promise<void> {
    let res: Response;
    try {
      res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });
    } catch (err) {
      this.logger.error(`Expo push request failed: ${(err as Error)?.message}`);
      throw err; // retry via BullMQ
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      this.logger.error(`Expo push HTTP ${res.status}: ${text}`);
      throw new Error(`Expo push HTTP ${res.status}`);
    }

    const json = (await res.json().catch(() => null)) as {
      data?: ExpoPushTicket[];
    } | null;
    const tickets = json?.data ?? [];

    for (let i = 0; i < tickets.length; i++) {
      const ticket = tickets[i];
      if (ticket.status === 'error') {
        const token = chunk[i]?.to;
        this.logger.warn(
          `Push error for token: ${ticket.message} (${ticket.details?.error})`,
        );
        // Token inválido/expirado => revoga.
        if (ticket.details?.error === 'DeviceNotRegistered' && token) {
          await this.repository.revokePushToken(token);
        }
      }
    }
  }
}
