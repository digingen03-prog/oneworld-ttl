import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { ProviderWalletService } from './provider-wallet.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { CreateProviderTopupSchema, CreateProviderTopupInput } from '../../common/validation';

@ApiTags('Admin — Provider Wallet')
@Controller('admin/provider-wallet')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class ProviderWalletController {
  constructor(private readonly providerWalletService: ProviderWalletService) {}

  @Get()
  @ApiOperation({ summary: 'Get TBO provider wallet balances and activity' })
  async getWallet() {
    return this.providerWalletService.getWallet();
  }

  @Get('topups')
  @ApiOperation({ summary: 'List provider topups' })
  async getTopups(@Query('status') status?: string) {
    return this.providerWalletService.getTopups(status);
  }

  @Post('topups')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Record a new TBO provider deposit' })
  async recordTopup(
    @CurrentUser() user: any,
    @Body(new ZodValidationPipe(CreateProviderTopupSchema)) dto: CreateProviderTopupInput,
  ) {
    return this.providerWalletService.recordTopup(dto, user.id);
  }

  @Post('topups/:id/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify provider topup and release into unallocated funding pool' })
  async verifyTopup(@Param('id') id: string, @CurrentUser() user: any) {
    return this.providerWalletService.verifyTopup(id, user.id);
  }

  @Post('topups/:id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject provider topup' })
  async rejectTopup(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() body?: { reason?: string },
  ) {
    return this.providerWalletService.rejectTopup(id, user.id, body?.reason);
  }

  @Post('reconcile')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reconcile provider wallet balance against statement' })
  async reconcile(
    @Body()
    body: {
      reportedBalance: number;
      startDate: string;
      endDate: string;
    },
  ) {
    return this.providerWalletService.reconcile(
      body.reportedBalance,
      body.startDate,
      body.endDate,
    );
  }
}
