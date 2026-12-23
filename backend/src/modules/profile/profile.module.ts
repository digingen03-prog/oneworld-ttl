import { Module } from '@nestjs/common';
import { ProfileController } from './profile.controller';
import { ProfileService } from './profile.service';
import { StorageService } from './storage.service';

@Module({
  controllers: [ProfileController],
  providers: [ProfileService, StorageService],
  exports: [ProfileService, StorageService],
})
export class ProfileModule {}
