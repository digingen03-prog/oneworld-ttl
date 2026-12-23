import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { FastifyReply } from 'fastify';
import { PrismaService } from '../database/prisma.service';
import { getTboConfig, getTboStatusLabels } from '../integrations/tbo/tbo.config';

@ApiTags('Health & Observability')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Basic service status' })
  @ApiResponse({ status: 200, description: 'Service is responding' })
  getStatus() {
    return {
      status: 'ok',
      service: 'oneworld-travel-api',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe for orchestrators' })
  @ApiResponse({ status: 200, description: 'Process is alive' })
  getLiveness() {
    return {
      status: 'alive',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe checking DB connectivity' })
  @ApiResponse({ status: 200, description: 'All core dependencies are healthy' })
  @ApiResponse({ status: 503, description: 'One or more dependencies are unhealthy' })
  async getReadiness(@Res() reply: FastifyReply) {
    let dbStatus = 'down';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbStatus = 'up';
    } catch {
      dbStatus = 'down';
    }

    const isHealthy = dbStatus === 'up';
    const tboConfig = getTboConfig();
    const statusLabels = getTboStatusLabels(tboConfig);
    const responsePayload = {
      status: isHealthy ? 'ready' : 'degraded',
      tboEnvironment: tboConfig.environment,
      liveTicketingEnabled: tboConfig.liveTicketingEnabled,
      environmentLabel: statusLabels.environmentLabel,
      ticketingLabel: statusLabels.ticketingLabel,
      ticketingMode: statusLabels.modeLabel,
      dependencies: {
        database: dbStatus,
        service: 'up',
      },
      timestamp: new Date().toISOString(),
    };

    return reply
      .status(isHealthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .send(responsePayload);
  }
}
