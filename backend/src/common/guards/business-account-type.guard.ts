import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { BusinessAccountType, UserRole } from '../types';
import { ACCOUNT_TYPES_KEY } from '../decorators/account-types.decorator';

@Injectable()
export class BusinessAccountTypeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const allowedTypes = this.reflector.getAllAndOverride<BusinessAccountType[]>(
      ACCOUNT_TYPES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!allowedTypes || allowedTypes.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();
    if (!user) {
      throw new ForbiddenException('Authentication required for this resource.');
    }

    // Super Admin retains platform-wide administrative access when not explicitly excluded by @Roles
    if (user.role === UserRole.SUPER_ADMIN) {
      return true;
    }

    const accountType = user.businessAccountType as BusinessAccountType | undefined;
    if (!accountType || !allowedTypes.includes(accountType)) {
      throw new ForbiddenException(
        'This endpoint is restricted to authorised business account types.',
      );
    }

    return true;
  }
}
