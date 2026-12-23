import { SetMetadata } from '@nestjs/common';
import { BusinessAccountType } from '../types';

export const ACCOUNT_TYPES_KEY = 'accountTypes';
export const AccountTypes = (...accountTypes: BusinessAccountType[]) =>
  SetMetadata(ACCOUNT_TYPES_KEY, accountTypes);
