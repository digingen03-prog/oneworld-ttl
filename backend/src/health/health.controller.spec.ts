import { Test, TestingModule } from '@nestjs/testing';
import { HealthController } from './health.controller';
import { PrismaService } from '../database/prisma.service';

describe('HealthController', () => {
  let healthController: HealthController;

  beforeEach(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      controllers: [HealthController],
      providers: [
        {
          provide: PrismaService,
          useValue: {
            $queryRaw: jest.fn().mockResolvedValue([{ 1: 1 }]),
          },
        },
      ],
    }).compile();

    healthController = moduleRef.get<HealthController>(HealthController);
  });

  describe('getStatus', () => {
    it('should return basic status ok and service identifier', () => {
      const result = healthController.getStatus();
      expect(result.status).toBe('ok');
      expect(result.service).toBe('oneworld-travel-api');
      expect(typeof result.uptimeSeconds).toBe('number');
    });
  });

  describe('getLiveness', () => {
    it('should return alive status', () => {
      const result = healthController.getLiveness();
      expect(result.status).toBe('alive');
    });
  });
});
