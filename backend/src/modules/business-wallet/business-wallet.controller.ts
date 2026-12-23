import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  ForbiddenException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BusinessWalletService } from './business-wallet.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { AccountTypes } from '../../common/decorators/account-types.decorator';
import { BusinessAccountTypeGuard } from '../../common/guards/business-account-type.guard';
import { BusinessAccountType, UserRole } from '../../common/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AllocateWalletFundsSchema, AllocateWalletFundsInput } from '../../common/validation';

@ApiTags('Business Wallet')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class BusinessWalletController {
  constructor(private readonly walletService: BusinessWalletService) {}

  // --- B2B Agency & Corporate Customer Routes ---
  @Get('business-wallet')
  @UseGuards(BusinessAccountTypeGuard)
  @AccountTypes(BusinessAccountType.TRAVEL_AGENCY, BusinessAccountType.CORPORATE)
  @ApiOperation({ summary: 'Get authenticated business account wallet details & balances' })
  async getMyWallet(@CurrentUser() user: any) {
    if (!user.businessAccountId) {
      throw new ForbiddenException('User is not associated with an active business account.');
    }
    return this.walletService.getWalletDetails(user.businessAccountId);
  }

  @Get('business-wallet/transactions')
  @UseGuards(BusinessAccountTypeGuard)
  @AccountTypes(BusinessAccountType.TRAVEL_AGENCY, BusinessAccountType.CORPORATE)
  @ApiOperation({ summary: 'Get transactions statement for authenticated business account' })
  async getMyTransactions(@CurrentUser() user: any) {
    if (!user.businessAccountId) {
      throw new ForbiddenException('User is not associated with an active business account.');
    }
    return this.walletService.getTransactions(user.businessAccountId);
  }

  // --- Super Admin Operations ---
  @Get('admin/business-wallets')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Super Admin: List all business wallets with current balances' })
  async getAllBusinessWallets() {
    return this.walletService.getAllBusinessWallets();
  }

  @Get('admin/wallet-allocations')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Super Admin: List all wallet allocation transactions' })
  async getAllAllocations() {
    return this.walletService.getAllAllocations();
  }

  @Post('admin/wallet-allocations')
  @UseGuards(RolesGuard)
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Super Admin: Allocate internal wallet funds from unallocated pool to B2B account' })
  async allocateFunds(
    @CurrentUser() user: any,
    @Body(new ZodValidationPipe(AllocateWalletFundsSchema)) dto: AllocateWalletFundsInput,
  ) {
    return this.walletService.allocateFunds(dto, user.id);
  }
}
