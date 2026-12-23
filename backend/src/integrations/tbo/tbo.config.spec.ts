import { getTboConfig, getTboStatusLabels } from './tbo.config';
import { AdminService } from '../../modules/admin/admin.service';
import { HealthController } from '../../health/health.controller';

describe('TBO Environment & Live Ticketing Status Separation', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  const cases = [
    {
      name: 'STAGING with live ticketing disabled',
      tboEnvironment: 'STAGING',
      liveTicketingEnabled: 'false',
      nodeEnv: 'development',
      expectedEnv: 'STAGING',
      expectedLive: false,
      expectedEnvLabel: 'Staging / Certification',
      expectedTicketingLabel: 'Live Ticketing Disabled',
      expectedModeLabel: 'Staging / Certification | Live Ticketing Disabled',
    },
    {
      name: 'STAGING with live ticketing enabled',
      tboEnvironment: 'STAGING',
      liveTicketingEnabled: 'true',
      nodeEnv: 'development',
      expectedEnv: 'STAGING',
      expectedLive: true,
      expectedEnvLabel: 'Staging / Certification',
      expectedTicketingLabel: 'Live Ticketing Enabled',
      expectedModeLabel: 'Staging / Certification | Live Ticketing Enabled',
    },
    {
      name: 'PRODUCTION with live ticketing disabled (dark launch)',
      tboEnvironment: 'PRODUCTION',
      liveTicketingEnabled: 'false',
      nodeEnv: 'production',
      expectedEnv: 'PRODUCTION',
      expectedLive: false,
      expectedEnvLabel: 'Production Environment',
      expectedTicketingLabel: 'Live Ticketing Disabled',
      expectedModeLabel: 'PRODUCTION ENVIRONMENT | LIVE TICKETING DISABLED',
    },
    {
      name: 'PRODUCTION with live ticketing enabled',
      tboEnvironment: 'PRODUCTION',
      liveTicketingEnabled: 'true',
      nodeEnv: 'production',
      expectedEnv: 'PRODUCTION',
      expectedLive: true,
      expectedEnvLabel: 'Production Environment',
      expectedTicketingLabel: 'Live Ticketing Enabled',
      expectedModeLabel: 'PRODUCTION ENVIRONMENT | LIVE TICKETING ENABLED',
    },
  ];

  it.each(cases)(
    'returns consistent separated status across tbo.config, AdminService, and HealthController for $name',
    async ({
      tboEnvironment,
      liveTicketingEnabled,
      nodeEnv,
      expectedEnv,
      expectedLive,
      expectedEnvLabel,
      expectedTicketingLabel,
      expectedModeLabel,
    }) => {
      process.env.TBO_ENVIRONMENT = tboEnvironment;
      process.env.TBO_LIVE_TICKETING_ENABLED = liveTicketingEnabled;
      process.env.NODE_ENV = nodeEnv;
      process.env.TBO_PASSWORD = 'super_secret_should_never_leak';

      const config = getTboConfig();
      const labels = getTboStatusLabels(config);

      expect(config.environment).toBe(expectedEnv);
      expect(config.liveTicketingEnabled).toBe(expectedLive);
      expect(labels.environmentLabel).toBe(expectedEnvLabel);
      expect(labels.ticketingLabel).toBe(expectedTicketingLabel);
      expect(labels.modeLabel).toBe(expectedModeLabel);

      // Verify AdminService.getSystemTicketingMode() matches & exposes no secrets
      const adminService = new AdminService({} as any);
      const adminMode = adminService.getSystemTicketingMode();
      expect(adminMode.tboEnvironment).toBe(expectedEnv);
      expect(adminMode.liveTicketingEnabled).toBe(expectedLive);
      expect(adminMode.environmentLabel).toBe(expectedEnvLabel);
      expect(adminMode.ticketingLabel).toBe(expectedTicketingLabel);
      expect(adminMode.modeLabel).toBe(expectedModeLabel);
      expect(JSON.stringify(adminMode)).not.toContain('super_secret_should_never_leak');

      // Verify HealthController.getReadiness() matches & exposes no secrets
      const mockPrisma = { $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]) };
      const healthController = new HealthController(mockPrisma as any);
      let capturedStatus = 0;
      let capturedPayload: any = null;
      const mockReply = {
        status: (code: number) => {
          capturedStatus = code;
          return {
            send: (payload: any) => {
              capturedPayload = payload;
              return payload;
            },
          };
        },
      };

      await healthController.getReadiness(mockReply as any);
      expect(capturedStatus).toBe(200);
      expect(capturedPayload.tboEnvironment).toBe(expectedEnv);
      expect(capturedPayload.liveTicketingEnabled).toBe(expectedLive);
      expect(capturedPayload.environmentLabel).toBe(expectedEnvLabel);
      expect(capturedPayload.ticketingLabel).toBe(expectedTicketingLabel);
      expect(capturedPayload.ticketingMode).toBe(expectedModeLabel);
      expect(JSON.stringify(capturedPayload)).not.toContain('super_secret_should_never_leak');
    },
  );
});
