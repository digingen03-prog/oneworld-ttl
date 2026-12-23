import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { UserRole } from '../../common/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { SupportService } from './support.service';

@ApiTags('Support Tickets')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Get('support/tickets')
  @ApiOperation({ summary: 'List support tickets (scoped to caller or all for Super Admin)' })
  async listTickets(@CurrentUser() user: any) {
    return this.supportService.listTickets(user);
  }

  @Post('support/tickets')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create a new support ticket' })
  async createTicket(
    @CurrentUser() user: any,
    @Body() body: { subject: string; priority?: string; bookingReference?: string },
  ) {
    return this.supportService.createTicket(user, body);
  }

  @Patch('admin/support/tickets/:id')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Super Admin: Update support ticket status' })
  async updateTicketStatus(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() body: { status: string },
  ) {
    return this.supportService.updateTicketStatus(id, body?.status, user.id);
  }
}
