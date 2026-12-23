import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Body,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BusinessAccountsService } from './business-accounts.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import {
  CreateIndividualCustomerSchema,
  CreateIndividualCustomerInput,
  CreateTravelAgencySchema,
  CreateTravelAgencyInput,
  CreateCorporateCompanySchema,
  CreateCorporateCompanyInput,
  UpdateBusinessAccountSchema,
  UpdateBusinessAccountInput,
} from '../../common/validation';

@ApiTags('Business Accounts')
@Controller('business-accounts')
@UseGuards(JwtAuthGuard, RolesGuard)
@ApiBearerAuth()
export class BusinessAccountsController {
  constructor(private readonly businessAccountsService: BusinessAccountsService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'List all business accounts (Agencies, Corporates, Individuals)' })
  async getAccounts(
    @Query('type') type?: string,
    @Query('status') status?: string,
  ) {
    return this.businessAccountsService.getBusinessAccounts(type, status);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Get business account profile, wallet balance, and members' })
  async getAccountById(@Param('id') id: string) {
    return this.businessAccountsService.getBusinessAccountById(id);
  }

  @Post('individual')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Super Admin: Create Individual Customer Account' })
  async createIndividual(
    @Body(new ZodValidationPipe(CreateIndividualCustomerSchema)) dto: CreateIndividualCustomerInput,
  ) {
    return this.businessAccountsService.createIndividualCustomer(dto);
  }

  @Post('travel-agency')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Super Admin: Create Travel Agency Account with dedicated wallet and markup' })
  async createTravelAgency(
    @CurrentUser() user: any,
    @Body(new ZodValidationPipe(CreateTravelAgencySchema)) dto: CreateTravelAgencyInput,
  ) {
    return this.businessAccountsService.createTravelAgency(dto, user.id);
  }

  @Post('corporate')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Super Admin: Create Corporate Company Account with dedicated wallet and markup' })
  async createCorporate(
    @CurrentUser() user: any,
    @Body(new ZodValidationPipe(CreateCorporateCompanySchema)) dto: CreateCorporateCompanyInput,
  ) {
    return this.businessAccountsService.createCorporateCompany(dto, user.id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update business account details, status, or markup percentage' })
  async updateAccount(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateBusinessAccountSchema)) dto: UpdateBusinessAccountInput,
  ) {
    return this.businessAccountsService.updateBusinessAccount(id, dto);
  }

  @Post(':id/suspend')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Suspend business account from making new bookings' })
  async suspendAccount(@Param('id') id: string) {
    return this.businessAccountsService.suspendBusinessAccount(id);
  }

  @Post(':id/activate')
  @Roles(UserRole.SUPER_ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Re-activate suspended business account' })
  async activateAccount(@Param('id') id: string) {
    return this.businessAccountsService.activateBusinessAccount(id);
  }
}
