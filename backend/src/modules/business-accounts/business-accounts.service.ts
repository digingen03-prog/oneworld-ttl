import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { BusinessWalletService } from '../business-wallet/business-wallet.service';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import {
  CreateIndividualCustomerInput,
  CreateTravelAgencyInput,
  CreateCorporateCompanyInput,
  UpdateBusinessAccountInput,
} from '../../common/validation';

@Injectable()
export class BusinessAccountsService {
  private readonly logger = new Logger(BusinessAccountsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly walletService: BusinessWalletService,
  ) {}

  /**
   * Super Admin creates an Individual Customer Account
   */
  async createIndividualCustomer(dto: CreateIndividualCustomerInput) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase().trim() },
    });

    if (existing) {
      throw new ConflictException('An account with this email address already exists.');
    }

    const passwordHash = await argon2.hash(dto.password);

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email.toLowerCase().trim(),
          passwordHash,
          role: 'CUSTOMER',
          isActive: true,
          isVerified: true,
        },
      });

      const customer = await tx.customer.create({
        data: {
          userId: user.id,
          firstName: dto.firstName.trim(),
          lastName: dto.lastName.trim(),
          phone: dto.phone.trim(),
          addressLine1: dto.addressLine1,
          city: dto.city,
          state: dto.state,
          country: dto.country || 'India',
          postalCode: dto.postalCode,
        },
      });

      const code = `IND-${randomBytes(3).toString('hex').toUpperCase()}`;
      const businessAccount = await tx.businessAccount.create({
        data: {
          code,
          name: `${dto.firstName} ${dto.lastName}`,
          type: 'INDIVIDUAL',
          status: 'ACTIVE',
          contactEmail: user.email,
          contactPhone: dto.phone.trim(),
          markupPercentage: 3.5,
        },
      });

      await tx.businessAccountMember.create({
        data: {
          businessAccountId: businessAccount.id,
          customerId: customer.id,
          isOwner: true,
          canBookWithWallet: false,
        },
      });

      return {
        id: businessAccount.id,
        code: businessAccount.code,
        name: businessAccount.name,
        type: businessAccount.type,
        status: businessAccount.status,
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
        },
        customer: {
          id: customer.id,
          firstName: customer.firstName,
          lastName: customer.lastName,
          phone: customer.phone,
        },
      };
    });
  }

  /**
   * Super Admin creates a Travel Agency Account
   */
  async createTravelAgency(dto: CreateTravelAgencyInput, adminUserId: string) {
    const code = `TA-${randomBytes(3).toString('hex').toUpperCase()}`;

    // 1. Create BusinessAccount & initial 0-balance BusinessWallet
    const result = await this.prisma.$transaction(async (tx) => {
      const account = await tx.businessAccount.create({
        data: {
          code,
          name: dto.name.trim(),
          legalName: dto.legalName.trim(),
          contactPerson: dto.contactPerson.trim(),
          contactEmail: dto.contactEmail.toLowerCase().trim(),
          contactPhone: dto.contactPhone.trim(),
          type: 'TRAVEL_AGENCY',
          status: 'ACTIVE',
          address: dto.address,
          city: dto.city,
          state: dto.state,
          country: dto.country || 'India',
          postalCode: dto.postalCode,
          gstNumber: dto.gstNumber,
          panNumber: dto.panNumber,
          defaultCurrency: dto.defaultCurrency || 'INR',
          markupPercentage: dto.markupPercentage ?? 3.5,
          notes: dto.notes,
        },
      });

      // Create initial wallet
      const wallet = await tx.businessWallet.create({
        data: {
          businessAccountId: account.id,
          availableBalance: new Prisma.Decimal(0),
          reservedBalance: new Prisma.Decimal(0),
          currency: dto.defaultCurrency || 'INR',
        },
      });

      // Also create an associated user login for the agency contact if email not exists
      const existingUser = await tx.user.findUnique({
        where: { email: dto.contactEmail.toLowerCase().trim() },
      });

      let userId = existingUser?.id;
      let customerId: string;

      if (!existingUser) {
        const tempPassword = `${randomBytes(12).toString('base64url')}A1!`;
        const passwordHash = await argon2.hash(tempPassword);
        const newUser = await tx.user.create({
          data: {
            email: dto.contactEmail.toLowerCase().trim(),
            passwordHash,
            role: 'CUSTOMER',
            isActive: true,
            isVerified: true,
          },
        });
        userId = newUser.id;

        const names = dto.contactPerson.split(' ');
        const firstName = names[0] || 'Agency';
        const lastName = names.slice(1).join(' ') || 'Admin';

        const customer = await tx.customer.create({
          data: {
            userId: newUser.id,
            firstName,
            lastName,
            phone: dto.contactPhone.trim(),
            addressLine1: dto.address,
            city: dto.city,
            state: dto.state,
            country: dto.country || 'India',
            postalCode: dto.postalCode,
          },
        });
        customerId = customer.id;
      } else {
        const cust = await tx.customer.findUnique({ where: { userId } });
        customerId = cust!.id;
      }

      await tx.businessAccountMember.create({
        data: {
          businessAccountId: account.id,
          customerId,
          isOwner: true,
          canBookWithWallet: true,
        },
      });

      return { account, wallet, userId };
    });

    // 2. If initial allocation is requested, process it via the allocation ledger
    if (dto.initialAllocation && dto.initialAllocation > 0) {
      await this.walletService.allocateFunds(
        {
          businessAccountId: result.account.id,
          amount: dto.initialAllocation,
          currency: dto.defaultCurrency || 'INR',
          reference: `INIT-ALLOC-${code}`,
          notes: 'Initial business account wallet allocation on onboarding',
        },
        adminUserId,
      );
    }

    this.logger.log(`Created Travel Agency ${result.account.name} (${result.account.code})`);
    return this.getBusinessAccountById(result.account.id);
  }

  /**
   * Super Admin creates a Corporate Company Account
   */
  async createCorporateCompany(dto: CreateCorporateCompanyInput, adminUserId: string) {
    const code = `CORP-${randomBytes(3).toString('hex').toUpperCase()}`;

    const result = await this.prisma.$transaction(async (tx) => {
      const account = await tx.businessAccount.create({
        data: {
          code,
          name: dto.name.trim(),
          legalName: dto.legalName.trim(),
          contactPerson: dto.contactPerson.trim(),
          contactEmail: dto.contactEmail.toLowerCase().trim(),
          contactPhone: dto.contactPhone.trim(),
          type: 'CORPORATE',
          status: 'ACTIVE',
          address: dto.address,
          city: dto.city,
          state: dto.state,
          country: dto.country || 'India',
          postalCode: dto.postalCode,
          gstNumber: dto.gstNumber,
          panNumber: dto.panNumber,
          defaultCurrency: dto.defaultCurrency || 'INR',
          markupPercentage: dto.markupPercentage ?? 3.5,
          notes: dto.notes,
        },
      });

      const wallet = await tx.businessWallet.create({
        data: {
          businessAccountId: account.id,
          availableBalance: new Prisma.Decimal(0),
          reservedBalance: new Prisma.Decimal(0),
          currency: dto.defaultCurrency || 'INR',
        },
      });

      const existingUser = await tx.user.findUnique({
        where: { email: dto.contactEmail.toLowerCase().trim() },
      });

      let customerId: string;
      if (!existingUser) {
        const tempPassword = `${randomBytes(12).toString('base64url')}A1!`;
        const passwordHash = await argon2.hash(tempPassword);
        const newUser = await tx.user.create({
          data: {
            email: dto.contactEmail.toLowerCase().trim(),
            passwordHash,
            role: 'CUSTOMER',
            isActive: true,
            isVerified: true,
          },
        });

        const names = dto.contactPerson.split(' ');
        const firstName = names[0] || 'Corporate';
        const lastName = names.slice(1).join(' ') || 'Admin';

        const customer = await tx.customer.create({
          data: {
            userId: newUser.id,
            firstName,
            lastName,
            phone: dto.contactPhone.trim(),
            addressLine1: dto.address,
            city: dto.city,
            state: dto.state,
            country: dto.country || 'India',
            postalCode: dto.postalCode,
          },
        });
        customerId = customer.id;
      } else {
        const cust = await tx.customer.findUnique({ where: { userId: existingUser.id } });
        customerId = cust!.id;
      }

      await tx.businessAccountMember.create({
        data: {
          businessAccountId: account.id,
          customerId,
          isOwner: true,
          canBookWithWallet: true,
        },
      });

      return { account, wallet };
    });

    if (dto.initialAllocation && dto.initialAllocation > 0) {
      await this.walletService.allocateFunds(
        {
          businessAccountId: result.account.id,
          amount: dto.initialAllocation,
          currency: dto.defaultCurrency || 'INR',
          reference: `INIT-ALLOC-${code}`,
          notes: 'Initial corporate wallet allocation on onboarding',
        },
        adminUserId,
      );
    }

    this.logger.log(`Created Corporate Account ${result.account.name} (${result.account.code})`);
    return this.getBusinessAccountById(result.account.id);
  }

  /**
   * List business accounts with wallet balances and filters
   */
  async getBusinessAccounts(type?: string, status?: string) {
    return this.prisma.businessAccount.findMany({
      where: {
        ...(type && { type: type as any }),
        ...(status && { status: status as any }),
      },
      include: {
        wallet: true,
        members: {
          include: {
            customer: {
              select: { firstName: true, lastName: true, phone: true },
            },
          },
        },
        _count: {
          select: { bookings: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Get single business account by ID
   */
  async getBusinessAccountById(id: string) {
    const account = await this.prisma.businessAccount.findUnique({
      where: { id },
      include: {
        wallet: {
          include: {
            transactions: { take: 10, orderBy: { createdAt: 'desc' } },
            allocations: { take: 5, orderBy: { createdAt: 'desc' } },
          },
        },
        members: {
          include: {
            customer: true,
          },
        },
        pricingRules: true,
        _count: {
          select: { bookings: true },
        },
      },
    });

    if (!account) {
      throw new NotFoundException('Business account not found');
    }

    return account;
  }

  /**
   * Update account status or markup configuration
   */
  async updateBusinessAccount(id: string, dto: UpdateBusinessAccountInput) {
    const account = await this.prisma.businessAccount.findUnique({ where: { id } });
    if (!account) {
      throw new NotFoundException('Business account not found');
    }

    return this.prisma.businessAccount.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.legalName !== undefined && { legalName: dto.legalName }),
        ...(dto.contactPerson !== undefined && { contactPerson: dto.contactPerson }),
        ...(dto.contactEmail !== undefined && { contactEmail: dto.contactEmail }),
        ...(dto.contactPhone !== undefined && { contactPhone: dto.contactPhone }),
        ...(dto.address !== undefined && { address: dto.address }),
        ...(dto.city !== undefined && { city: dto.city }),
        ...(dto.state !== undefined && { state: dto.state }),
        ...(dto.country !== undefined && { country: dto.country }),
        ...(dto.postalCode !== undefined && { postalCode: dto.postalCode }),
        ...(dto.gstNumber !== undefined && { gstNumber: dto.gstNumber }),
        ...(dto.panNumber !== undefined && { panNumber: dto.panNumber }),
        ...(dto.markupPercentage !== undefined && { markupPercentage: dto.markupPercentage }),
        ...(dto.status !== undefined && { status: dto.status as any }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
      },
    });
  }

  /**
   * Suspend business account
   */
  async suspendBusinessAccount(id: string) {
    return this.updateBusinessAccount(id, { status: 'SUSPENDED' });
  }

  /**
   * Activate business account
   */
  async activateBusinessAccount(id: string) {
    return this.updateBusinessAccount(id, { status: 'ACTIVE' });
  }
}
