import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { PricingService } from './pricing.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/types';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PricingRuleSchema, PricingRuleInput } from '../../common/validation';

@ApiTags('Admin — Pricing Rules')
@Controller('admin/pricing-rules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.SUPER_ADMIN)
@ApiBearerAuth()
export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  @Get()
  @ApiOperation({ summary: 'List all pricing and markup rules' })
  async getRules(@Query('businessAccountId') businessAccountId?: string) {
    return this.pricingService.getPricingRules(businessAccountId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a new pricing and markup rule' })
  async createRule(@Body(new ZodValidationPipe(PricingRuleSchema)) dto: PricingRuleInput) {
    return this.pricingService.createPricingRule(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update an existing pricing rule' })
  async updateRule(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PricingRuleSchema.partial())) dto: Partial<PricingRuleInput>,
  ) {
    return this.pricingService.updatePricingRule(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete a pricing rule' })
  async deleteRule(@Param('id') id: string) {
    return this.pricingService.deletePricingRule(id);
  }
}
