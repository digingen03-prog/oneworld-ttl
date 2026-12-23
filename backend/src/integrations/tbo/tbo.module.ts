import { Module } from '@nestjs/common';
import { TboClient } from './tbo.client';
import { TboLoggerService } from './tbo-logger.service';

@Module({
  providers: [TboLoggerService, TboClient],
  exports: [TboLoggerService, TboClient],
})
export class TboModule {}
