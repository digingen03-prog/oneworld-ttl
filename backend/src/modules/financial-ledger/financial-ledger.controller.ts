import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { FinancialLedgerService } from './financial-ledger.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/types';

/**
 * Strictly READ-ONLY Super Admin General Ledger endpoints.
 * Ledger transactions are immutable; no write/update/delete routes are exposed.
 */
@ApiTags('Admin — General Ledger (Read-Only)')
@Controller('admin/ledger')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class FinancialLedgerController {
  constructor(private readonly ledgerService: FinancialLedgerService) {}

  @Get('accounts')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: List Chart of Accounts with calculated debit/credit totals' })
  async getAccounts() {
    return this.ledgerService.getLedgerAccounts();
  }

  @Get('transactions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Query immutable double-entry General Ledger transactions' })
  @ApiQuery({ name: 'page', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'search', required: false })
  @ApiQuery({ name: 'dateFrom', required: false })
  @ApiQuery({ name: 'dateTo', required: false })
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'accountCode', required: false })
  @ApiQuery({ name: 'bookingReference', required: false })
  async getTransactions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('dateFrom') dateFrom?: string,
    @Query('dateTo') dateTo?: string,
    @Query('type') transactionType?: string,
    @Query('accountCode') accountCode?: string,
    @Query('bookingReference') bookingReference?: string,
  ) {
    return this.ledgerService.getLedgerTransactions({
      page: page ? parseInt(page, 10) : 1,
      limit: limit ? parseInt(limit, 10) : 20,
      search,
      dateFrom,
      dateTo,
      transactionType,
      accountCode,
      bookingReference,
    });
  }

  @Get('transactions/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Super Admin: Retrieve full double-entry details for a single ledger transaction' })
  async getTransactionById(@Param('id') id: string) {
    return this.ledgerService.getLedgerTransactionById(id);
  }
}
