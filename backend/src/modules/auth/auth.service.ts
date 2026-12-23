import {
  Injectable,
  BadRequestException,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../database/prisma.service';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { RegisterInput, LoginInput, RefreshTokenInput } from '../../common/validation';
import { UserRole } from '@prisma/client';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  /**
   * Register a new Customer (Role: CUSTOMER, Type: INDIVIDUAL)
   */
  async register(dto: RegisterInput) {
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
          role: UserRole.CUSTOMER,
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
        },
      });

      // Individual business account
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

      const tokens = await this.generateTokens(
        user.id,
        user.email,
        user.role,
        businessAccount.id,
        tx,
      );

      return {
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          firstName: customer.firstName,
          lastName: customer.lastName,
          accountType: 'INDIVIDUAL',
        },
        ...tokens,
      };
    });
  }

  /**
   * Login for both Super Admin and Customers
   */
  async login(dto: LoginInput) {
    const email = dto.email.toLowerCase().trim();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        customer: {
          include: {
            memberships: {
              include: {
                businessAccount: {
                  include: {
                    wallet: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('This account has been deactivated. Please contact support.');
    }

    const isValidPassword = await argon2.verify(user.passwordHash, dto.password);
    if (!isValidPassword) {
      await this.prisma.auditLog
        ?.create({
          data: {
            userId: user.id,
            action: 'AUTH_LOGIN_FAILED',
            entityName: 'User',
            entityId: user.id,
            details: { email: user.email },
          },
        })
        .catch(() => null);
      throw new UnauthorizedException('Invalid email or password');
    }

    const primaryMembership = user.customer?.memberships?.[0];
    const businessAccount = primaryMembership?.businessAccount;

    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
      businessAccount?.id || null,
    );

    await this.prisma.auditLog
      ?.create({
        data: {
          userId: user.id,
          action: 'AUTH_LOGIN_SUCCESS',
          entityName: 'User',
          entityId: user.id,
          details: {
            role: user.role,
            businessAccountType: businessAccount?.type || (user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'INDIVIDUAL'),
          },
        },
      })
      .catch(() => null);

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.customer?.firstName || 'Admin',
        lastName: user.customer?.lastName || 'User',
        businessAccountId: businessAccount?.id || null,
        businessAccountName: businessAccount?.name || null,
        businessAccountType: businessAccount?.type || (user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'INDIVIDUAL'),
        businessWalletId: businessAccount?.wallet?.id || null,
      },
      ...tokens,
    };
  }

  /**
   * Refresh Token rotation
   */
  async refresh(dto: RefreshTokenInput) {
    const tokenHash = createHash('sha256').update(dto.refreshToken).digest('hex');

    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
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
        },
      },
    });

    if (!storedToken || storedToken.isRevoked || storedToken.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token is invalid or expired. Please sign in again.');
    }

    if (!storedToken.user?.isActive) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: storedToken.userId, isRevoked: false },
        data: { isRevoked: true },
      });
      throw new UnauthorizedException('This account has been deactivated. Please contact support.');
    }

    // Revoke old refresh token (rotation)
    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { isRevoked: true },
    });

    const user = storedToken.user;
    const businessAccount = user.customer?.memberships?.[0]?.businessAccount;

    return this.generateTokens(
      user.id,
      user.email,
      user.role,
      businessAccount?.id || null,
    );
  }

  /**
   * Logout and revoke refresh tokens
   */
  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      const tokenHash = createHash('sha256').update(refreshToken).digest('hex');
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash, userId },
        data: { isRevoked: true },
      });
    } else {
      await this.prisma.refreshToken.updateMany({
        where: { userId },
        data: { isRevoked: true },
      });
    }

    return { message: 'Successfully logged out.' };
  }

  /**
   * Fetch authenticated user identity and context
   */
  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        createdAt: true,
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            city: true,
            country: true,
            memberships: {
              select: {
                id: true,
                isOwner: true,
                canBookWithWallet: true,
                businessAccount: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    type: true,
                    status: true,
                    markupPercentage: true,
                    defaultCurrency: true,
                    wallet: {
                      select: {
                        id: true,
                        availableBalance: true,
                        reservedBalance: true,
                        currency: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const membership = user.customer?.memberships?.[0];
    const bAccount = membership?.businessAccount;

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      customer: user.customer
        ? {
            id: user.customer.id,
            firstName: user.customer.firstName,
            lastName: user.customer.lastName,
            phone: user.customer.phone,
          }
        : null,
      businessAccount: bAccount || null,
    };
  }

  private async generateTokens(
    userId: string,
    email: string,
    role: UserRole,
    businessAccountId?: string | null,
    tx?: any,
  ) {
    const payload = {
      sub: userId,
      email,
      role,
      businessAccountId,
    };

    const accessToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_ACCESS_SECRET || 'oneworld_access_secret_super_secure_key_2026_dev',
      expiresIn: '15m',
    });

    const rawRefreshToken = randomBytes(40).toString('hex');
    const tokenHash = createHash('sha256').update(rawRefreshToken).digest('hex');
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const db = tx || this.prisma;
    await db.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: 900, // 15 mins in seconds
    };
  }
}
