import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../../database/prisma.service';
import { StorageService } from './storage.service';
import {
  UpdatePersonalProfileInput,
  ChangePasswordInput,
  UpdateCompanyProfileInput,
} from '../../common/validation';

@Injectable()
export class ProfileService {
  private readonly logger = new Logger(ProfileService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storageService: StorageService,
  ) {}

  private async loadFullUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        customer: {
          include: {
            memberships: {
              include: {
                businessAccount: true,
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Authenticated user account not found.');
    }

    return user;
  }

  private formatProfileResponse(user: any) {
    const membership = user.customer?.memberships?.[0] || null;
    const bAccount = membership?.businessAccount || null;

    const accountType =
      user.role === 'SUPER_ADMIN'
        ? 'SUPER_ADMIN'
        : bAccount?.type || 'INDIVIDUAL';

    const isBusinessAccount =
      user.role === 'CUSTOMER' &&
      bAccount &&
      (bAccount.type === 'TRAVEL_AGENCY' || bAccount.type === 'CORPORATE');

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
        isVerified: user.isVerified,
        createdAt: user.createdAt.toISOString(),
      },
      accountType,
      accountStatus: !user.isActive
        ? 'SUSPENDED'
        : isBusinessAccount
        ? bAccount.status
        : 'ACTIVE',
      personal: {
        firstName: user.customer?.firstName || (user.role === 'SUPER_ADMIN' ? 'Super' : ''),
        lastName: user.customer?.lastName || (user.role === 'SUPER_ADMIN' ? 'Admin' : ''),
        phone: user.customer?.phone || '',
        addressLine1: user.customer?.addressLine1 || '',
        city: user.customer?.city || '',
        state: user.customer?.state || '',
        country: user.customer?.country || 'India',
        postalCode: user.customer?.postalCode || '',
      },
      membership: membership
        ? {
            id: membership.id,
            isOwner: membership.isOwner,
            canBookWithWallet: membership.canBookWithWallet,
          }
        : null,
      company: isBusinessAccount ? this.formatCompany(bAccount, Boolean(membership?.isOwner)) : null,
    };
  }

  private formatCompany(bAccount: any, canEditCompany: boolean) {
    return {
      id: bAccount.id,
      code: bAccount.code,
      type: bAccount.type,
      status: bAccount.status,
      name: bAccount.name,
      legalName: bAccount.legalName || '',
      registeredAddress: bAccount.registeredAddress || '',
      officeAddress: bAccount.officeAddress || bAccount.address || '',
      address: bAccount.address || '',
      city: bAccount.city || '',
      state: bAccount.state || '',
      country: bAccount.country || 'India',
      postalCode: bAccount.postalCode || '',
      contactEmail: bAccount.contactEmail || '',
      contactPhone: bAccount.contactPhone || '',
      website: bAccount.website || '',
      registrationNumber: bAccount.registrationNumber || '',
      gstNumber: bAccount.gstNumber || '',
      panNumber: bAccount.panNumber || '',
      taxId: bAccount.taxId || '',
      contactPerson: bAccount.contactPerson || '',
      contactDesignation: bAccount.contactDesignation || '',
      logoFileId: bAccount.logoFileId || null,
      logoUrl: bAccount.logoUrl || null,
      defaultCurrency: bAccount.defaultCurrency,
      canEditCompany,
      updatedAt: bAccount.updatedAt?.toISOString?.() || null,
    };
  }

  async getProfile(userId: string) {
    const user = await this.loadFullUser(userId);
    return this.formatProfileResponse(user);
  }

  async updatePersonalProfile(userId: string, dto: UpdatePersonalProfileInput) {
    const user = await this.loadFullUser(userId);

    await this.prisma.$transaction(async (tx) => {
      await tx.customer.upsert({
        where: { userId: user.id },
        update: {
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone,
          addressLine1: dto.addressLine1 ?? null,
          city: dto.city ?? null,
          state: dto.state ?? null,
          country: dto.country ?? null,
          postalCode: dto.postalCode ?? null,
        },
        create: {
          userId: user.id,
          firstName: dto.firstName,
          lastName: dto.lastName,
          phone: dto.phone,
          addressLine1: dto.addressLine1 ?? null,
          city: dto.city ?? null,
          state: dto.state ?? null,
          country: dto.country ?? 'India',
          postalCode: dto.postalCode ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'PERSONAL_PROFILE_UPDATED',
          entityName: 'Customer',
          entityId: user.customer?.id || user.id,
          details: {
            fieldsUpdated: [
              'firstName',
              'lastName',
              'phone',
              'addressLine1',
              'city',
              'state',
              'country',
              'postalCode',
            ],
          },
        },
      });
    });

    this.logger.log(`Updated personal profile for userId=${userId}`);
    return this.getProfile(userId);
  }

  async changePassword(userId: string, dto: ChangePasswordInput) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, isActive: true },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive or not found.');
    }

    const isCurrentValid = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!isCurrentValid) {
      throw new BadRequestException('Current password is incorrect.');
    }

    const newHash = await argon2.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });

      // Revoke all active refresh tokens to invalidate other sessions
      await tx.refreshToken.updateMany({
        where: { userId: user.id, isRevoked: false },
        data: { isRevoked: true },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'PASSWORD_CHANGED',
          entityName: 'User',
          entityId: user.id,
          details: { sessionsRevoked: true },
        },
      });
    });

    this.logger.log(`Password updated and sessions revoked for userId=${userId}`);

    return {
      message: 'Password updated successfully. Please sign in again with your new password.',
      requireReauth: true,
    };
  }

  private async resolveAuthorizedCompanyMember(userId: string, requireEditPermission: boolean) {
    const user = await this.loadFullUser(userId);

    if (user.role !== 'CUSTOMER') {
      throw new ForbiddenException('Only Travel Agency or Corporate customer accounts manage a company profile here.');
    }

    const membership = user.customer?.memberships?.[0];
    const bAccount = membership?.businessAccount;

    if (!membership || !bAccount || (bAccount.type !== 'TRAVEL_AGENCY' && bAccount.type !== 'CORPORATE')) {
      throw new ForbiddenException('Individual accounts do not have a business company profile.');
    }

    if (requireEditPermission && !membership.isOwner) {
      throw new ForbiddenException('Only the business account owner is permitted to modify company details or logo.');
    }

    return { user, membership, businessAccount: bAccount };
  }

  async getCompanyProfile(userId: string) {
    const { membership, businessAccount } = await this.resolveAuthorizedCompanyMember(userId, false);
    return this.formatCompany(businessAccount, Boolean(membership.isOwner));
  }

  async updateCompanyProfile(userId: string, dto: UpdateCompanyProfileInput) {
    const { user, businessAccount } = await this.resolveAuthorizedCompanyMember(userId, true);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.businessAccount.update({
        where: { id: businessAccount.id },
        data: {
          name: dto.name,
          legalName: dto.legalName ?? null,
          registeredAddress: dto.registeredAddress ?? null,
          officeAddress: dto.officeAddress ?? null,
          address: dto.officeAddress ?? dto.address ?? dto.registeredAddress ?? businessAccount.address,
          country: dto.country,
          state: dto.state ?? null,
          city: dto.city ?? null,
          postalCode: dto.postalCode ?? null,
          contactEmail: dto.contactEmail,
          contactPhone: dto.contactPhone,
          website: dto.website ?? null,
          registrationNumber: dto.registrationNumber ?? null,
          gstNumber: dto.gstNumber ?? null,
          taxId: dto.taxId ?? null,
          contactPerson: dto.contactPerson ?? null,
          contactDesignation: dto.contactDesignation ?? null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'COMPANY_PROFILE_UPDATED',
          entityName: 'BusinessAccount',
          entityId: businessAccount.id,
          details: { companyName: saved.name, accountType: saved.type },
        },
      });

      return saved;
    });

    this.logger.log(`Updated company profile businessAccount=${businessAccount.id} by userId=${userId}`);
    return this.formatCompany(updated, true);
  }

  async uploadCompanyLogo(
    userId: string,
    fileBuffer: Buffer,
    originalName: string,
    declaredMimeType?: string,
  ) {
    const { user, businessAccount } = await this.resolveAuthorizedCompanyMember(userId, true);

    const stored = await this.storageService.storeCompanyLogo({
      buffer: fileBuffer,
      originalName,
      declaredMimeType,
      businessAccountId: businessAccount.id,
      uploadedByUserId: user.id,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.businessAccount.update({
        where: { id: businessAccount.id },
        data: {
          logoFileId: stored.fileId,
          logoUrl: stored.logoUrl,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'COMPANY_LOGO_UPDATED',
          entityName: 'BusinessAccount',
          entityId: businessAccount.id,
          details: { fileId: stored.fileId, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes },
        },
      });

      return saved;
    });

    return this.formatCompany(updated, true);
  }

  async removeCompanyLogo(userId: string) {
    const { user, businessAccount } = await this.resolveAuthorizedCompanyMember(userId, true);

    const updated = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.businessAccount.update({
        where: { id: businessAccount.id },
        data: {
          logoFileId: null,
          logoUrl: null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: 'COMPANY_LOGO_REMOVED',
          entityName: 'BusinessAccount',
          entityId: businessAccount.id,
        },
      });

      return saved;
    });

    return this.formatCompany(updated, true);
  }
}
