import {
  PrismaClient,
  UserRole,
  BusinessAccountType,
  BusinessAccountStatus,
  LedgerAccountType,
} from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  console.log('====================================================');
  console.log('   ONE WORLD TOURS AND TRAVEL — DATABASE SEEDING    ');
  console.log('====================================================');

  // --------------------------------------------------------------------------
  // 1. CHART OF ACCOUNTS (DOUBLE-ENTRY GENERAL LEDGER)
  // --------------------------------------------------------------------------
  const defaultAccounts = [
    { code: '1001-BANK-ONEWORLD', name: 'One World Operating Bank', type: LedgerAccountType.ASSET, currency: 'INR' },
    { code: '1002-PROVIDER-TBO', name: 'Central TBO Provider Deposit', type: LedgerAccountType.ASSET, currency: 'INR' },
    { code: '1003-GATEWAY-CLEARING', name: 'Payment Gateway Clearing', type: LedgerAccountType.ASSET, currency: 'INR' },
    { code: '2001-LIAB-UNALLOCATED', name: 'Unallocated Verified Provider Pool', type: LedgerAccountType.LIABILITY, currency: 'INR' },
    { code: '2002-LIAB-AGENCY-WALLETS', name: 'Agency Wallet Balances', type: LedgerAccountType.LIABILITY, currency: 'INR' },
    { code: '2003-LIAB-CORP-WALLETS', name: 'Corporate Wallet Balances', type: LedgerAccountType.LIABILITY, currency: 'INR' },
    { code: '2004-LIAB-RESERVATIONS', name: 'Booking Wallet Reservations', type: LedgerAccountType.LIABILITY, currency: 'INR' },
    { code: '4001-REV-MARKUP', name: 'Flight Markup Revenue', type: LedgerAccountType.REVENUE, currency: 'INR' },
    { code: '5001-EXP-TBO-FARES', name: 'Flight Cost of Goods Sold (TBO)', type: LedgerAccountType.EXPENSE, currency: 'INR' },
  ];

  const ledgerAccountMap: Record<string, string> = {};
  for (const acc of defaultAccounts) {
    const record = await prisma.ledgerAccount.upsert({
      where: { code: acc.code },
      update: { name: acc.name, type: acc.type },
      create: {
        code: acc.code,
        name: acc.name,
        type: acc.type,
        currency: acc.currency,
        isActive: true,
      },
    });
    ledgerAccountMap[acc.code] = record.id;
  }
  console.log(`[Seed] 1. Verified ${defaultAccounts.length} Chart of Accounts in General Ledger.`);

  // --------------------------------------------------------------------------
  // 2. SYSTEM SETTINGS
  // --------------------------------------------------------------------------
  const defaultSettings = [
    { key: 'COMPANY_NAME', value: 'ONE WORLD TOURS AND TRAVEL', description: 'Legal entity name', isPublic: true },
    { key: 'DEFAULT_CURRENCY', value: 'INR', description: 'Base operating currency', isPublic: true },
    { key: 'TIMEZONE', value: 'Asia/Kolkata', description: 'Default system timezone', isPublic: true },
    { key: 'TBO_ENVIRONMENT', value: 'STAGING', description: 'TBO Flight API Environment', isPublic: false },
    { key: 'DEFAULT_MARKUP_PERCENT', value: '3.5', description: 'Default platform markup percentage', isPublic: false },
  ];

  for (const s of defaultSettings) {
    await prisma.systemSetting.upsert({
      where: { key: s.key },
      update: { value: s.value },
      create: s,
    });
  }
  console.log('[Seed] 2. Core System Settings verified.');

  // --------------------------------------------------------------------------
  // 3. ROLE 1: SUPER ADMIN
  // --------------------------------------------------------------------------
  const adminEmail = (process.env.INITIAL_SUPER_ADMIN_EMAIL || 'admin@oneworldtours.example').toLowerCase().trim();
  const rawAdminPassword = process.env.INITIAL_SUPER_ADMIN_PASSWORD || 'AdminSecurePassword123!';
  const adminPasswordHash = await argon2.hash(rawAdminPassword);

  let adminUser = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!adminUser) {
    adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash: adminPasswordHash,
        role: UserRole.SUPER_ADMIN,
        isActive: true,
        isVerified: true,
      },
    });

    await prisma.customer.create({
      data: {
        userId: adminUser.id,
        firstName: 'OneWorld',
        lastName: 'SuperAdmin',
        phone: '+919999999999',
        addressLine1: 'Corporate Headquarters, Connaught Place',
        city: 'New Delhi',
        state: 'Delhi',
        country: 'India',
        postalCode: '110001',
      },
    });
    console.log(`[Seed] 3. Super Admin created: ${adminEmail}`);
  } else {
    console.log(`[Seed] 3. Super Admin verified: ${adminEmail}`);
  }

  // --------------------------------------------------------------------------
  // 4. CENTRAL TBO PROVIDER WALLET (STARTS AT ₹0.00 — FUNDED DYNAMICALLY)
  // --------------------------------------------------------------------------
  let providerWallet = await prisma.providerWallet.findUnique({
    where: { providerName: 'TBO' },
  });

  if (!providerWallet) {
    providerWallet = await prisma.providerWallet.create({
      data: {
        providerName: 'TBO',
        currency: 'INR',
        verifiedBalance: 0,
        unallocatedBalance: 0,
      },
    });
    console.log('[Seed] 4. Central TBO Provider Wallet initialized at ₹0.00 (dynamic funding).');
  } else {
    console.log(
      `[Seed] 4. Central TBO Provider Wallet preserved (Verified: ₹${providerWallet.verifiedBalance}, Pool: ₹${providerWallet.unallocatedBalance}).`,
    );
  }

  // --------------------------------------------------------------------------
  // 5. ROLE 2A: CUSTOMER — TRAVEL AGENCY (B2B WALLET & CUSTOM MARKUP)
  // --------------------------------------------------------------------------
  const agencyEmail = 'agency@skytravels.example';
  const agencyPasswordHash = await argon2.hash('AgencyPassword123!');

  let agencyUser = await prisma.user.findUnique({ where: { email: agencyEmail } });
  if (!agencyUser) {
    agencyUser = await prisma.user.create({
      data: {
        email: agencyEmail,
        passwordHash: agencyPasswordHash,
        role: UserRole.CUSTOMER,
        isActive: true,
        isVerified: true,
      },
    });

    const agencyCustomer = await prisma.customer.create({
      data: {
        userId: agencyUser.id,
        firstName: 'Rajesh',
        lastName: 'Sharma',
        phone: '+919811223344',
        addressLine1: 'Shop 14, Inner Circle, Connaught Place',
        city: 'New Delhi',
        state: 'Delhi',
        country: 'India',
        postalCode: '110001',
      },
    });

    const agencyAccount = await prisma.businessAccount.create({
      data: {
        name: 'Sky Travels Pvt Ltd',
        legalName: 'Sky Travels Private Limited',
        code: 'AGY-001',
        type: BusinessAccountType.TRAVEL_AGENCY,
        status: BusinessAccountStatus.ACTIVE,
        contactPerson: 'Rajesh Sharma',
        contactEmail: agencyEmail,
        contactPhone: '+919811223344',
        address: 'Shop 14, Inner Circle, Connaught Place',
        city: 'New Delhi',
        state: 'Delhi',
        country: 'India',
        postalCode: '110001',
        gstNumber: '07AABCS1429B1Z4',
        panNumber: 'AABCS1429B',
        defaultCurrency: 'INR',
        markupPercentage: 4.0, // 4.0% custom markup
        notes: 'Premium high-volume IATA accredited travel agency partner',
      },
    });

    await prisma.businessAccountMember.create({
      data: {
        businessAccountId: agencyAccount.id,
        customerId: agencyCustomer.id,
        isOwner: true,
        canBookWithWallet: true,
      },
    });

    // Create Business Wallet starting at ₹0.00 (funded dynamically via Admin Wallet Allocations)
    await prisma.businessWallet.create({
      data: {
        businessAccountId: agencyAccount.id,
        currency: 'INR',
        availableBalance: 0,
        reservedBalance: 0,
      },
    });

    console.log(`[Seed] 5. Travel Agency Customer created: ${agencyEmail} (Wallet: ₹0.00, Markup: 4.0%)`);
  } else {
    console.log(`[Seed] 5. Travel Agency Customer verified: ${agencyEmail}`);
  }

  // --------------------------------------------------------------------------
  // 6. ROLE 2B: CUSTOMER — CORPORATE COMPANY (B2B WALLET & CUSTOM MARKUP)
  // --------------------------------------------------------------------------
  const corporateEmail = 'corporate@acmecorp.example';
  const corporatePasswordHash = await argon2.hash('CorporatePassword123!');

  let corporateUser = await prisma.user.findUnique({ where: { email: corporateEmail } });
  if (!corporateUser) {
    corporateUser = await prisma.user.create({
      data: {
        email: corporateEmail,
        passwordHash: corporatePasswordHash,
        role: UserRole.CUSTOMER,
        isActive: true,
        isVerified: true,
      },
    });

    const corporateCustomer = await prisma.customer.create({
      data: {
        userId: corporateUser.id,
        firstName: 'Priya',
        lastName: 'Mehta',
        phone: '+919822334455',
        addressLine1: 'Tower B, Bandra Kurla Complex',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
        postalCode: '400051',
      },
    });

    const corporateAccount = await prisma.businessAccount.create({
      data: {
        name: 'Acme Global Technologies Ltd',
        legalName: 'Acme Global Enterprises Limited',
        code: 'CORP-001',
        type: BusinessAccountType.CORPORATE,
        status: BusinessAccountStatus.ACTIVE,
        contactPerson: 'Priya Mehta',
        contactEmail: corporateEmail,
        contactPhone: '+919822334455',
        address: 'Tower B, Bandra Kurla Complex',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
        postalCode: '400051',
        gstNumber: '27AAACA1234A1Z9',
        panNumber: 'AAACA1234A',
        defaultCurrency: 'INR',
        markupPercentage: 2.5, // 2.5% negotiated corporate rate
        notes: 'Corporate travel contract with monthly billing and verified ledger tracking',
      },
    });

    await prisma.businessAccountMember.create({
      data: {
        businessAccountId: corporateAccount.id,
        customerId: corporateCustomer.id,
        isOwner: true,
        canBookWithWallet: true,
      },
    });

    // Create Business Wallet starting at ₹0.00 (funded dynamically via Admin Wallet Allocations)
    await prisma.businessWallet.create({
      data: {
        businessAccountId: corporateAccount.id,
        currency: 'INR',
        availableBalance: 0,
        reservedBalance: 0,
      },
    });

    console.log(`[Seed] 6. Corporate Customer created: ${corporateEmail} (Wallet: ₹0.00, Markup: 2.5%)`);
  } else {
    console.log(`[Seed] 6. Corporate Customer verified: ${corporateEmail}`);
  }

  // --------------------------------------------------------------------------
  // 7. ROLE 2C: CUSTOMER — INDIVIDUAL RETAIL TRAVELER
  // --------------------------------------------------------------------------
  const travelerEmail = 'traveler@gmail.example';
  const travelerPasswordHash = await argon2.hash('TravelerPassword123!');

  let travelerUser = await prisma.user.findUnique({ where: { email: travelerEmail } });
  if (!travelerUser) {
    travelerUser = await prisma.user.create({
      data: {
        email: travelerEmail,
        passwordHash: travelerPasswordHash,
        role: UserRole.CUSTOMER,
        isActive: true,
        isVerified: true,
      },
    });

    await prisma.customer.create({
      data: {
        userId: travelerUser.id,
        firstName: 'Rohan',
        lastName: 'Verma',
        phone: '+919833445566',
        addressLine1: '12th Main, HAL 2nd Stage, Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        country: 'India',
        postalCode: '560038',
      },
    });
    console.log(`[Seed] 7. Individual Retail Customer created: ${travelerEmail} (Online Gateway & 3.5% Platform Markup)`);
  } else {
    console.log(`[Seed] 7. Individual Retail Customer verified: ${travelerEmail}`);
  }

  // --------------------------------------------------------------------------
  // 8. DYNAMIC PRICING & MARKUP RULES
  // --------------------------------------------------------------------------
  const agencyAccount = await prisma.businessAccount.findUnique({ where: { code: 'AGY-001' } });
  const corpAccount = await prisma.businessAccount.findUnique({ where: { code: 'CORP-001' } });

  const seedRules = [
    {
      name: 'Sky Travels Delhi-Mumbai Express Route Rate',
      businessAccountId: agencyAccount?.id || null,
      airlineCode: null,
      origin: 'DEL',
      destination: 'BOM',
      markupType: 'PERCENTAGE',
      markupValue: 3.0, // Special 3.0% rate on DEL -> BOM
      priority: 20,
      isActive: true,
    },
    {
      name: 'Acme Corp Preferred Carrier (IndiGo)',
      businessAccountId: corpAccount?.id || null,
      airlineCode: '6E',
      origin: null,
      destination: null,
      markupType: 'PERCENTAGE',
      markupValue: 2.0, // Special 2.0% on IndiGo
      priority: 15,
      isActive: true,
    },
    {
      name: 'Goa Holiday Sector Peak Surcharge',
      businessAccountId: null,
      airlineCode: null,
      origin: 'BOM',
      destination: 'GOI',
      markupType: 'FIXED',
      markupValue: 350, // Fixed ₹350 per ticket on BOM -> GOI
      priority: 10,
      isActive: true,
    },
  ];

  for (const r of seedRules) {
    const existingRule = await prisma.pricingRule.findFirst({ where: { name: r.name } });
    if (!existingRule) {
      await prisma.pricingRule.create({ data: r });
    }
  }
  console.log('[Seed] 8. Three Tier-1 and Tier-2 Pricing Rules initialized.');

  console.log('====================================================');
  console.log('         DATABASE SEEDING COMPLETED SUCCESSFULLY    ');
  console.log('====================================================');
  console.log('\n--- SEEDED USERS & TEST ACCOUNTS FOR ALL ROLES ---');
  console.table([
    {
      Role: 'SUPER_ADMIN',
      AccountType: 'N/A (Super Admin)',
      Email: adminEmail,
      Password: rawAdminPassword,
      EntityName: 'One World Tours & Travel HQ',
      WalletBalance: '₹0.00 (Dynamic)',
      ConfiguredMarkup: 'Full Admin',
    },
    {
      Role: 'CUSTOMER',
      AccountType: 'TRAVEL_AGENCY',
      Email: agencyEmail,
      Password: 'AgencyPassword123!',
      EntityName: 'Sky Travels Pvt Ltd (AGY-001)',
      WalletBalance: '₹0.00 (Dynamic)',
      ConfiguredMarkup: '4.00%',
    },
    {
      Role: 'CUSTOMER',
      AccountType: 'CORPORATE',
      Email: corporateEmail,
      Password: 'CorporatePassword123!',
      EntityName: 'Acme Global Technologies (CORP-001)',
      WalletBalance: '₹0.00 (Dynamic)',
      ConfiguredMarkup: '2.50%',
    },
    {
      Role: 'CUSTOMER',
      AccountType: 'INDIVIDUAL',
      Email: travelerEmail,
      Password: 'TravelerPassword123!',
      EntityName: 'Rohan Verma (Retail Traveler)',
      WalletBalance: 'Online Payment Gateway',
      ConfiguredMarkup: '3.50% (Default)',
    },
  ]);
  console.log('====================================================\n');
}

main()
  .catch((e) => {
    console.error('[Seed Error]:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
