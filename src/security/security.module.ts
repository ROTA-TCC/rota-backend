import { Module } from '@nestjs/common';
import { DrizzleModule } from '../drizzle/drizzle.module';
import { MailModule } from '../mail/mail.module';
import { SecurityMonitorService } from './services/security-monitor.service';

@Module({
  imports: [DrizzleModule, MailModule],
  providers: [SecurityMonitorService],
  exports: [SecurityMonitorService],
})
export class SecurityModule {}
