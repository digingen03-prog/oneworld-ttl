import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from '../../database/prisma.service';

export interface JwtPayload {
  sub: string;
  email: string;
  role: 'SUPER_ADMIN' | 'CUSTOMER';
  businessAccountId?: string | null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_ACCESS_SECRET || 'oneworld_access_secret_super_secure_key_2026_dev',
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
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

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive or not found.');
    }

    const primaryMembership = user.customer?.memberships?.[0];
    const businessAccount = primaryMembership?.businessAccount;

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      customerId: user.customer?.id,
      firstName: user.customer?.firstName,
      lastName: user.customer?.lastName,
      businessAccountId: businessAccount?.id || null,
      businessAccountType: businessAccount?.type || (user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'INDIVIDUAL'),
      businessWalletId: businessAccount?.wallet?.id || null,
    };
  }
}
