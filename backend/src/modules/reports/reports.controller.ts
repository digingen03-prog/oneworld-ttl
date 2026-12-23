import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BusinessAccountType } from '../../common/types';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BusinessAccountTypeGuard } from '../../common/guards/business-account-type.guard';
import { AccountTypes } from '../../common/decorators/account-types.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ReportsService } from './reports.service';

@ApiTags('Portal Reports')
@Controller('reports')
@UseGuards(JwtAuthGuard, BusinessAccountTypeGuard)
@ApiBearerAuth()
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('agency')
  @AccountTypes(BusinessAccountType.TRAVEL_AGENCY)
  @ApiOperation({ summary: 'Travel Agency tenant-scoped sales, airline, route, customer & wallet reports' })
  async getAgencyReports(
    @CurrentUser() user: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getBusinessAccountReport(
      user.businessAccountId,
      'TRAVEL_AGENCY',
      { from, to },
    );
  }

  @Get('corporate')
  @AccountTypes(BusinessAccountType.CORPORATE)
  @ApiOperation({ summary: 'Corporate tenant-scoped travel expenditure, employee, airline & route reports' })
  async getCorporateReports(
    @CurrentUser() user: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.reportsService.getBusinessAccountReport(
      user.businessAccountId,
      'CORPORATE',
      { from, to },
    );
  }
}
