-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('SUPER_ADMIN', 'CUSTOMER');

-- CreateEnum
CREATE TYPE "BusinessAccountType" AS ENUM ('INDIVIDUAL', 'TRAVEL_AGENCY', 'CORPORATE');

-- CreateEnum
CREATE TYPE "BusinessAccountStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'CLOSED');

-- CreateEnum
CREATE TYPE "TripType" AS ENUM ('ONE_WAY', 'ROUND_TRIP', 'MULTI_CITY');

-- CreateEnum
CREATE TYPE "CabinClass" AS ENUM ('ALL', 'ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('DRAFT', 'PENDING_PAYMENT', 'PAYMENT_CONFIRMED', 'PROCESSING', 'BOOKED', 'TICKETING', 'TICKETED', 'PENDING_VERIFICATION', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PassengerType" AS ENUM ('ADULT', 'CHILD', 'INFANT');

-- CreateEnum
CREATE TYPE "SSRType" AS ENUM ('MEAL', 'SEAT', 'BAGGAGE');

-- CreateEnum
CREATE TYPE "ProviderTopupStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'RECONCILED');

-- CreateEnum
CREATE TYPE "WalletReservationStatus" AS ENUM ('PENDING', 'SETTLED', 'RELEASED');

-- CreateEnum
CREATE TYPE "WalletTransactionType" AS ENUM ('PROVIDER_FUNDED_ALLOCATION', 'BOOKING_RESERVATION', 'BOOKING_DEDUCTION', 'RESERVATION_RELEASE', 'REFUND_CREDIT', 'ADMIN_ADJUSTMENT', 'REVERSAL');

-- CreateEnum
CREATE TYPE "LedgerAccountType" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('INITIATED', 'SUCCESS', 'FAILED', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "CancellationRequestStatus" AS ENUM ('REQUESTED', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'CANCELLED', 'FAILED', 'REJECTED');

-- CreateEnum
CREATE TYPE "FlightChangeRequestStatus" AS ENUM ('REQUESTED', 'QUOTED', 'PAYMENT_PENDING', 'IN_PROGRESS', 'PENDING_VERIFICATION', 'PENDING_ADMIN_ASSISTANCE', 'COMPLETED', 'FAILED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ScheduleChangeType" AS ENUM ('AIRLINE_CANCELLATION', 'POSTPONEMENT', 'DEPARTURE_TIME_CHANGE', 'ARRIVAL_TIME_CHANGE', 'FLIGHT_NUMBER_CHANGE', 'CONNECTING_FLIGHT_CHANGE', 'SIGNIFICANT_ITINERARY_CHANGE');

-- CreateEnum
CREATE TYPE "ScheduleChangeCustomerDecision" AS ENUM ('PENDING', 'ACCEPT_REVISED', 'REQUEST_ALTERNATIVE', 'REQUEST_CANCELLATION_REFUND', 'CONTACT_SUPPORT');

-- CreateEnum
CREATE TYPE "ScheduleChangeAdminStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'AWAITING_PROVIDER', 'RESOLVED', 'ESCALATED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_verified" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(30) NOT NULL,
    "address_line1" VARCHAR(255),
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "country" VARCHAR(100),
    "postal_code" VARCHAR(20),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_accounts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "legal_name" VARCHAR(200),
    "contact_person" VARCHAR(100),
    "contact_designation" VARCHAR(100),
    "contact_email" VARCHAR(100) NOT NULL,
    "contact_phone" VARCHAR(30) NOT NULL,
    "website" VARCHAR(255),
    "type" "BusinessAccountType" NOT NULL DEFAULT 'TRAVEL_AGENCY',
    "status" "BusinessAccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "address" VARCHAR(255),
    "registered_address" VARCHAR(255),
    "office_address" VARCHAR(255),
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "country" VARCHAR(100) DEFAULT 'India',
    "postal_code" VARCHAR(20),
    "registration_number" VARCHAR(100),
    "gst_number" VARCHAR(30),
    "pan_number" VARCHAR(30),
    "tax_id" VARCHAR(50),
    "logo_file_id" UUID,
    "logo_url" VARCHAR(500),
    "default_currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "markup_percentage" DECIMAL(5,2) NOT NULL DEFAULT 3.50,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "business_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_account_members" (
    "id" UUID NOT NULL,
    "business_account_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "is_owner" BOOLEAN NOT NULL DEFAULT false,
    "can_book_with_wallet" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "business_account_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flight_searches" (
    "id" UUID NOT NULL,
    "trace_id" VARCHAR(100) NOT NULL,
    "user_id" UUID,
    "business_account_id" UUID,
    "trip_type" "TripType" NOT NULL,
    "origin" VARCHAR(3) NOT NULL,
    "destination" VARCHAR(3) NOT NULL,
    "departure_date" DATE NOT NULL,
    "return_date" DATE,
    "adults" INTEGER NOT NULL DEFAULT 1,
    "children" INTEGER NOT NULL DEFAULT 0,
    "infants" INTEGER NOT NULL DEFAULT 0,
    "cabin_class" "CabinClass" NOT NULL DEFAULT 'ECONOMY',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "flight_searches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flight_search_segments" (
    "id" UUID NOT NULL,
    "flight_search_id" UUID NOT NULL,
    "origin" VARCHAR(3) NOT NULL,
    "destination" VARCHAR(3) NOT NULL,
    "departure_date" DATE NOT NULL,

    CONSTRAINT "flight_search_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flight_offers" (
    "id" UUID NOT NULL,
    "flight_search_id" UUID NOT NULL,
    "result_index" TEXT NOT NULL,
    "is_lcc" BOOLEAN NOT NULL,
    "validating_airline" VARCHAR(3) NOT NULL,
    "base_fare" DECIMAL(18,4) NOT NULL,
    "taxes" DECIMAL(18,4) NOT NULL,
    "markup" DECIMAL(18,4) NOT NULL,
    "total_selling_price" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "raw_payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "flight_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fare_quotes" (
    "id" UUID NOT NULL,
    "trace_id" VARCHAR(100) NOT NULL,
    "result_index" TEXT NOT NULL,
    "business_account_id" UUID,
    "is_price_changed" BOOLEAN NOT NULL DEFAULT false,
    "old_fare" DECIMAL(18,4),
    "new_fare" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "raw_quote" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fare_quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fare_rules" (
    "id" UUID NOT NULL,
    "trace_id" VARCHAR(100) NOT NULL,
    "result_index" TEXT NOT NULL,
    "rule_text" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fare_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "booking_reference" VARCHAR(30) NOT NULL,
    "customer_id" UUID NOT NULL,
    "business_account_id" UUID,
    "status" "BookingStatus" NOT NULL DEFAULT 'DRAFT',
    "is_lcc" BOOLEAN NOT NULL,
    "origin" VARCHAR(3) NOT NULL,
    "destination" VARCHAR(3) NOT NULL,
    "departure_date" DATE NOT NULL,
    "return_date" DATE,
    "total_provider_fare" DECIMAL(18,4) NOT NULL,
    "total_tax" DECIMAL(18,4) NOT NULL,
    "total_markup" DECIMAL(18,4) NOT NULL,
    "total_selling_price" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "tbo_trace_id" VARCHAR(100) NOT NULL,
    "tbo_result_index" TEXT,
    "tbo_return_result_index" TEXT,
    "flight_offer_id" UUID,
    "return_flight_offer_id" UUID,
    "return_is_lcc" BOOLEAN,
    "offer_expires_at" TIMESTAMPTZ(6),
    "tbo_pnr" VARCHAR(50),
    "tbo_booking_id" VARCHAR(50),
    "tbo_return_pnr" VARCHAR(50),
    "tbo_return_booking_id" VARCHAR(50),
    "contact_email" VARCHAR(100),
    "contact_phone" VARCHAR(30),
    "ticket_issued_at" TIMESTAMPTZ(6),
    "branding_snapshot" JSONB,
    "original_itinerary_snapshot" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_segments" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "trip_indicator" INTEGER NOT NULL DEFAULT 1,
    "airline_code" VARCHAR(3) NOT NULL,
    "airline_name" VARCHAR(100) NOT NULL,
    "flight_number" VARCHAR(20) NOT NULL,
    "craft" VARCHAR(20),
    "origin_airport" VARCHAR(3) NOT NULL,
    "origin_terminal" VARCHAR(20),
    "destination_airport" VARCHAR(3) NOT NULL,
    "destination_terminal" VARCHAR(20),
    "departure_time" TIMESTAMPTZ(6) NOT NULL,
    "arrival_time" TIMESTAMPTZ(6) NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "stops" INTEGER NOT NULL DEFAULT 0,
    "cabin_class" "CabinClass" NOT NULL DEFAULT 'ECONOMY',
    "baggage_allowance" VARCHAR(50),
    "cabin_baggage" VARCHAR(50),

    CONSTRAINT "booking_segments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passengers" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "type" "PassengerType" NOT NULL DEFAULT 'ADULT',
    "title" VARCHAR(10) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "gender" VARCHAR(10) NOT NULL,
    "date_of_birth" DATE NOT NULL,
    "email" VARCHAR(100),
    "contact_number" VARCHAR(30),

    CONSTRAINT "passengers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "passenger_documents" (
    "id" UUID NOT NULL,
    "passenger_id" UUID NOT NULL,
    "document_type" VARCHAR(20) NOT NULL DEFAULT 'PASSPORT',
    "document_number_encrypted" VARCHAR(255) NOT NULL,
    "expiry_date" DATE,
    "issue_country" VARCHAR(3),

    CONSTRAINT "passenger_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_ssrs" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "passenger_id" UUID NOT NULL,
    "ssr_type" "SSRType" NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,

    CONSTRAINT "booking_ssrs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_bookings" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "provider_name" VARCHAR(50) NOT NULL DEFAULT 'TBO',
    "provider_pnr" VARCHAR(50),
    "provider_booking_id" VARCHAR(50),
    "raw_response" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tickets" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "passenger_id" UUID NOT NULL,
    "trip_indicator" INTEGER NOT NULL DEFAULT 1,
    "ticket_number" VARCHAR(50) NOT NULL,
    "provider_ticket_id" VARCHAR(50),
    "issue_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" VARCHAR(20) NOT NULL DEFAULT 'ISSUED',

    CONSTRAINT "tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_status_history" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "from_status" "BookingStatus" NOT NULL,
    "to_status" "BookingStatus" NOT NULL,
    "reason" VARCHAR(255),
    "changed_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_price_breakdowns" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "provider_base_fare" DECIMAL(18,4) NOT NULL,
    "taxes" DECIMAL(18,4) NOT NULL,
    "provider_charges" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "platform_markup" DECIMAL(18,4) NOT NULL,
    "total_selling_price" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',

    CONSTRAINT "booking_price_breakdowns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_wallets" (
    "id" UUID NOT NULL,
    "provider_name" VARCHAR(50) NOT NULL DEFAULT 'TBO',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "verified_balance" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "unallocated_balance" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "provider_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_topups" (
    "id" UUID NOT NULL,
    "provider_wallet_id" UUID NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "provider_reference" VARCHAR(100) NOT NULL,
    "bank_reference" VARCHAR(100) NOT NULL,
    "proof_file_url" VARCHAR(500),
    "status" "ProviderTopupStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "recorded_by_user_id" UUID NOT NULL,
    "verified_by_user_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verified_at" TIMESTAMPTZ(6),

    CONSTRAINT "provider_topups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_wallet_transactions" (
    "id" UUID NOT NULL,
    "provider_wallet_id" UUID NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "balance_after" DECIMAL(18,4) NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "provider_reconciliations" (
    "id" UUID NOT NULL,
    "provider_wallet_id" UUID NOT NULL,
    "statement_start_date" DATE NOT NULL,
    "statement_end_date" DATE NOT NULL,
    "reported_balance" DECIMAL(18,4) NOT NULL,
    "ledger_balance" DECIMAL(18,4) NOT NULL,
    "discrepancy" DECIMAL(18,4) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'BALANCED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "provider_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "business_wallets" (
    "id" UUID NOT NULL,
    "business_account_id" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "available_balance" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "reserved_balance" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "business_wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_allocations" (
    "id" UUID NOT NULL,
    "business_wallet_id" UUID NOT NULL,
    "provider_topup_id" UUID,
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "reference" VARCHAR(100) NOT NULL,
    "notes" TEXT,
    "allocated_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_reservations" (
    "id" UUID NOT NULL,
    "business_wallet_id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "status" "WalletReservationStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "wallet_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wallet_transactions" (
    "id" UUID NOT NULL,
    "business_wallet_id" UUID NOT NULL,
    "type" "WalletTransactionType" NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "balance_after" DECIMAL(18,4) NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "booking_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_accounts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "type" "LedgerAccountType" NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_transactions" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(100) NOT NULL,
    "description" TEXT NOT NULL,
    "posted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "ledger_transaction_id" UUID NOT NULL,
    "ledger_account_id" UUID NOT NULL,
    "entry_type" "LedgerEntryType" NOT NULL,
    "amount" DECIMAL(18,4) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_reconciliations" (
    "id" UUID NOT NULL,
    "ledger_account_id" UUID NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "opening_balance" DECIMAL(18,4) NOT NULL,
    "closing_balance" DECIMAL(18,4) NOT NULL,
    "calculated_balance" DECIMAL(18,4) NOT NULL,
    "discrepancy" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "status" VARCHAR(30) NOT NULL DEFAULT 'BALANCED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "gateway_order_id" VARCHAR(100) NOT NULL,
    "gateway_payment_id" VARCHAR(100),
    "amount" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" "PaymentStatus" NOT NULL DEFAULT 'INITIATED',
    "payment_method" VARCHAR(50),
    "raw_payload" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "event_id" VARCHAR(100) NOT NULL,
    "event_type" VARCHAR(100) NOT NULL,
    "provider" VARCHAR(50) NOT NULL,
    "payload" JSONB NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "processed_at" TIMESTAMPTZ(6),
    "error" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refunds" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(100),
    "idempotency_key" VARCHAR(120),
    "booking_id" UUID NOT NULL,
    "payment_id" UUID,
    "cancellation_request_id" UUID,
    "flight_change_request_id" UUID,
    "destination" VARCHAR(30) NOT NULL DEFAULT 'PAYMENT_GATEWAY',
    "amount" DECIMAL(18,4) NOT NULL,
    "provider_refund_amount" DECIMAL(18,4),
    "airline_penalty" DECIMAL(18,4),
    "provider_charges" DECIMAL(18,4),
    "platform_fee" DECIMAL(18,4),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" VARCHAR(40) NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(255),
    "gateway_refund_id" VARCHAR(100),
    "ledger_transaction_ref" VARCHAR(100),
    "raw_gateway_response" JSONB,
    "approved_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),

    CONSTRAINT "refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "invoice_number" VARCHAR(50) NOT NULL,
    "subtotal" DECIMAL(18,4) NOT NULL,
    "tax_amount" DECIMAL(18,4) NOT NULL,
    "total_amount" DECIMAL(18,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "pdf_url" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pricing_rules" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "business_account_id" UUID,
    "markup_type" VARCHAR(20) NOT NULL DEFAULT 'PERCENTAGE',
    "markup_value" DECIMAL(18,4) NOT NULL,
    "applies_to_role" VARCHAR(50) NOT NULL DEFAULT 'ALL',
    "airline_code" VARCHAR(3),
    "origin" VARCHAR(3),
    "destination" VARCHAR(3),
    "priority" INTEGER NOT NULL DEFAULT 0,
    "min_markup" DECIMAL(18,4),
    "max_markup" DECIMAL(18,4),
    "effective_from" TIMESTAMPTZ(6),
    "effective_to" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pricing_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_provider_logs" (
    "id" UUID NOT NULL,
    "booking_id" UUID,
    "operation" VARCHAR(100) NOT NULL,
    "endpoint" VARCHAR(255) NOT NULL,
    "request_payload_masked" JSONB,
    "response_payload_masked" JSONB,
    "status_code" INTEGER,
    "duration_ms" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_provider_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "entity_name" VARCHAR(50) NOT NULL,
    "entity_id" VARCHAR(100),
    "ip_address" VARCHAR(50),
    "user_agent" VARCHAR(255),
    "details" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "booking_id" UUID,
    "category" VARCHAR(60),
    "idempotency_key" VARCHAR(150),
    "title" VARCHAR(200) NOT NULL,
    "message" TEXT NOT NULL,
    "type" VARCHAR(50) NOT NULL DEFAULT 'INFO',
    "delivery_status" VARCHAR(30) NOT NULL DEFAULT 'DELIVERED',
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "metadata" JSONB,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_templates" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "subject" VARCHAR(200) NOT NULL,
    "body_template" TEXT NOT NULL,
    "type" VARCHAR(20) NOT NULL DEFAULT 'EMAIL',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_tickets" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "booking_id" UUID,
    "subject" VARCHAR(200) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" UUID NOT NULL,
    "filename" VARCHAR(255) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "s3_key" VARCHAR(500) NOT NULL,
    "s3_bucket" VARCHAR(100) NOT NULL,
    "uploaded_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "value" TEXT NOT NULL,
    "description" VARCHAR(255),
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cancellation_requests" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(60) NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "booking_id" UUID NOT NULL,
    "business_account_id" UUID,
    "requested_by_user_id" UUID,
    "cancellation_type" VARCHAR(30) NOT NULL DEFAULT 'VOLUNTARY',
    "is_partial" BOOLEAN NOT NULL DEFAULT false,
    "passenger_ids" JSONB,
    "ticket_ids" JSONB,
    "status" "CancellationRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "original_selling_price" DECIMAL(18,4) NOT NULL,
    "estimated_airline_penalty" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "estimated_provider_charges" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "estimated_platform_fee" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "estimated_refund_amount" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "confirmed_airline_penalty" DECIMAL(18,4),
    "confirmed_provider_refund" DECIMAL(18,4),
    "confirmed_customer_refund" DECIMAL(18,4),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "tbo_change_request_id" VARCHAR(60),
    "tbo_credit_note_no" VARCHAR(80),
    "provider_status_code" INTEGER,
    "provider_remarks" TEXT,
    "raw_provider_response" JSONB,
    "reason" VARCHAR(255),
    "admin_notes" TEXT,
    "confirmed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "cancellation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flight_change_requests" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(60) NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "booking_id" UUID NOT NULL,
    "business_account_id" UUID,
    "requested_by_user_id" UUID,
    "change_scope" VARCHAR(30) NOT NULL DEFAULT 'DATE_TIME',
    "passenger_ids" JSONB,
    "status" "FlightChangeRequestStatus" NOT NULL DEFAULT 'REQUESTED',
    "original_itinerary" JSONB NOT NULL,
    "requested_itinerary" JSONB NOT NULL,
    "new_trace_id" VARCHAR(100),
    "new_result_index" VARCHAR(255),
    "quote_expires_at" TIMESTAMPTZ(6),
    "original_selling_price" DECIMAL(18,4) NOT NULL,
    "new_selling_price" DECIMAL(18,4) NOT NULL,
    "airline_change_penalty" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "additional_taxes" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "fare_difference" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "amount_payable" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "refund_due" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "internal_new_provider_fare" DECIMAL(18,4),
    "internal_new_markup" DECIMAL(18,4),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "tbo_change_request_id" VARCHAR(60),
    "new_tbo_pnr" VARCHAR(50),
    "new_tbo_booking_id" VARCHAR(50),
    "requires_admin_assistance" BOOLEAN NOT NULL DEFAULT false,
    "provider_remarks" TEXT,
    "raw_provider_response" JSONB,
    "payment_id" UUID,
    "reason" VARCHAR(255),
    "admin_notes" TEXT,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "flight_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "schedule_changes" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(60) NOT NULL,
    "idempotency_key" VARCHAR(150) NOT NULL,
    "booking_id" UUID NOT NULL,
    "business_account_id" UUID,
    "provider_pnr" VARCHAR(50),
    "provider_change_reference" VARCHAR(100),
    "change_type" "ScheduleChangeType" NOT NULL,
    "original_itinerary" JSONB NOT NULL,
    "updated_itinerary" JSONB NOT NULL,
    "alternative_itinerary" JSONB,
    "raw_provider_snapshot" JSONB,
    "involuntary_waiver_eligible" BOOLEAN NOT NULL DEFAULT true,
    "notification_status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "notified_at" TIMESTAMPTZ(6),
    "customer_decision" "ScheduleChangeCustomerDecision" NOT NULL DEFAULT 'PENDING',
    "customer_decision_at" TIMESTAMPTZ(6),
    "customer_decision_notes" TEXT,
    "admin_status" "ScheduleChangeAdminStatus" NOT NULL DEFAULT 'OPEN',
    "verified_provider_outcome" BOOLEAN NOT NULL DEFAULT false,
    "handled_by_user_id" UUID,
    "admin_notes" TEXT,
    "detected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "schedule_changes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_user_id_key" ON "customers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "business_accounts_code_key" ON "business_accounts"("code");

-- CreateIndex
CREATE UNIQUE INDEX "business_account_members_business_account_id_customer_id_key" ON "business_account_members"("business_account_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "flight_searches_trace_id_key" ON "flight_searches"("trace_id");

-- CreateIndex
CREATE INDEX "flight_searches_trace_id_idx" ON "flight_searches"("trace_id");

-- CreateIndex
CREATE INDEX "flight_searches_business_account_id_idx" ON "flight_searches"("business_account_id");

-- CreateIndex
CREATE INDEX "flight_offers_flight_search_id_idx" ON "flight_offers"("flight_search_id");

-- CreateIndex
CREATE INDEX "fare_quotes_trace_id_idx" ON "fare_quotes"("trace_id");

-- CreateIndex
CREATE INDEX "fare_rules_trace_id_idx" ON "fare_rules"("trace_id");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_booking_reference_key" ON "bookings"("booking_reference");

-- CreateIndex
CREATE INDEX "bookings_customer_id_idx" ON "bookings"("customer_id");

-- CreateIndex
CREATE INDEX "bookings_business_account_id_idx" ON "bookings"("business_account_id");

-- CreateIndex
CREATE INDEX "bookings_status_idx" ON "bookings"("status");

-- CreateIndex
CREATE INDEX "bookings_status_created_at_idx" ON "bookings"("status", "created_at");

-- CreateIndex
CREATE INDEX "bookings_booking_reference_idx" ON "bookings"("booking_reference");

-- CreateIndex
CREATE INDEX "bookings_tbo_trace_id_idx" ON "bookings"("tbo_trace_id");

-- CreateIndex
CREATE UNIQUE INDEX "passenger_documents_passenger_id_key" ON "passenger_documents"("passenger_id");

-- CreateIndex
CREATE UNIQUE INDEX "provider_bookings_booking_id_key" ON "provider_bookings"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "tickets_ticket_number_key" ON "tickets"("ticket_number");

-- CreateIndex
CREATE UNIQUE INDEX "booking_price_breakdowns_booking_id_key" ON "booking_price_breakdowns"("booking_id");

-- CreateIndex
CREATE UNIQUE INDEX "provider_wallets_provider_name_key" ON "provider_wallets"("provider_name");

-- CreateIndex
CREATE UNIQUE INDEX "business_wallets_business_account_id_key" ON "business_wallets"("business_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_allocations_reference_key" ON "wallet_allocations"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "wallet_reservations_booking_id_key" ON "wallet_reservations"("booking_id");

-- CreateIndex
CREATE INDEX "wallet_transactions_business_wallet_id_idx" ON "wallet_transactions"("business_wallet_id");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_code_key" ON "ledger_accounts"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_transactions_reference_key" ON "ledger_transactions"("reference");

-- CreateIndex
CREATE INDEX "ledger_entries_ledger_account_id_idx" ON "ledger_entries"("ledger_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "payments_gateway_order_id_key" ON "payments"("gateway_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_event_id_key" ON "payment_webhook_events"("event_id");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_reference_key" ON "refunds"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "refunds_idempotency_key_key" ON "refunds"("idempotency_key");

-- CreateIndex
CREATE INDEX "refunds_booking_id_idx" ON "refunds"("booking_id");

-- CreateIndex
CREATE INDEX "refunds_status_idx" ON "refunds"("status");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_number_key" ON "invoices"("invoice_number");

-- CreateIndex
CREATE INDEX "pricing_rules_business_account_id_idx" ON "pricing_rules"("business_account_id");

-- CreateIndex
CREATE INDEX "pricing_rules_airline_code_idx" ON "pricing_rules"("airline_code");

-- CreateIndex
CREATE INDEX "pricing_rules_origin_destination_idx" ON "pricing_rules"("origin", "destination");

-- CreateIndex
CREATE INDEX "booking_provider_logs_booking_id_idx" ON "booking_provider_logs"("booking_id");

-- CreateIndex
CREATE INDEX "booking_provider_logs_operation_idx" ON "booking_provider_logs"("operation");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_idempotency_key_key" ON "notifications"("idempotency_key");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_idx" ON "notifications"("user_id", "is_read");

-- CreateIndex
CREATE INDEX "notifications_booking_id_idx" ON "notifications"("booking_id");

-- CreateIndex
CREATE INDEX "notifications_delivery_status_idx" ON "notifications"("delivery_status");

-- CreateIndex
CREATE UNIQUE INDEX "notification_templates_code_key" ON "notification_templates"("code");

-- CreateIndex
CREATE UNIQUE INDEX "files_s3_key_key" ON "files"("s3_key");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_key_key" ON "system_settings"("key");

-- CreateIndex
CREATE UNIQUE INDEX "cancellation_requests_reference_key" ON "cancellation_requests"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "cancellation_requests_idempotency_key_key" ON "cancellation_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "cancellation_requests_booking_id_idx" ON "cancellation_requests"("booking_id");

-- CreateIndex
CREATE INDEX "cancellation_requests_business_account_id_idx" ON "cancellation_requests"("business_account_id");

-- CreateIndex
CREATE INDEX "cancellation_requests_status_idx" ON "cancellation_requests"("status");

-- CreateIndex
CREATE INDEX "cancellation_requests_tbo_change_request_id_idx" ON "cancellation_requests"("tbo_change_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "flight_change_requests_reference_key" ON "flight_change_requests"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "flight_change_requests_idempotency_key_key" ON "flight_change_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "flight_change_requests_booking_id_idx" ON "flight_change_requests"("booking_id");

-- CreateIndex
CREATE INDEX "flight_change_requests_business_account_id_idx" ON "flight_change_requests"("business_account_id");

-- CreateIndex
CREATE INDEX "flight_change_requests_status_idx" ON "flight_change_requests"("status");

-- CreateIndex
CREATE INDEX "flight_change_requests_tbo_change_request_id_idx" ON "flight_change_requests"("tbo_change_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_changes_reference_key" ON "schedule_changes"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "schedule_changes_idempotency_key_key" ON "schedule_changes"("idempotency_key");

-- CreateIndex
CREATE INDEX "schedule_changes_booking_id_idx" ON "schedule_changes"("booking_id");

-- CreateIndex
CREATE INDEX "schedule_changes_business_account_id_idx" ON "schedule_changes"("business_account_id");

-- CreateIndex
CREATE INDEX "schedule_changes_admin_status_idx" ON "schedule_changes"("admin_status");

-- CreateIndex
CREATE INDEX "schedule_changes_customer_decision_idx" ON "schedule_changes"("customer_decision");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_account_members" ADD CONSTRAINT "business_account_members_business_account_id_fkey" FOREIGN KEY ("business_account_id") REFERENCES "business_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_account_members" ADD CONSTRAINT "business_account_members_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flight_search_segments" ADD CONSTRAINT "flight_search_segments_flight_search_id_fkey" FOREIGN KEY ("flight_search_id") REFERENCES "flight_searches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flight_offers" ADD CONSTRAINT "flight_offers_flight_search_id_fkey" FOREIGN KEY ("flight_search_id") REFERENCES "flight_searches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_business_account_id_fkey" FOREIGN KEY ("business_account_id") REFERENCES "business_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_flight_offer_id_fkey" FOREIGN KEY ("flight_offer_id") REFERENCES "flight_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_return_flight_offer_id_fkey" FOREIGN KEY ("return_flight_offer_id") REFERENCES "flight_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_segments" ADD CONSTRAINT "booking_segments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passengers" ADD CONSTRAINT "passengers_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "passenger_documents" ADD CONSTRAINT "passenger_documents_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passengers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_ssrs" ADD CONSTRAINT "booking_ssrs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_ssrs" ADD CONSTRAINT "booking_ssrs_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passengers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_bookings" ADD CONSTRAINT "provider_bookings_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_passenger_id_fkey" FOREIGN KEY ("passenger_id") REFERENCES "passengers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_status_history" ADD CONSTRAINT "booking_status_history_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_price_breakdowns" ADD CONSTRAINT "booking_price_breakdowns_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_topups" ADD CONSTRAINT "provider_topups_provider_wallet_id_fkey" FOREIGN KEY ("provider_wallet_id") REFERENCES "provider_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_topups" ADD CONSTRAINT "provider_topups_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_topups" ADD CONSTRAINT "provider_topups_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_wallet_transactions" ADD CONSTRAINT "provider_wallet_transactions_provider_wallet_id_fkey" FOREIGN KEY ("provider_wallet_id") REFERENCES "provider_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "provider_reconciliations" ADD CONSTRAINT "provider_reconciliations_provider_wallet_id_fkey" FOREIGN KEY ("provider_wallet_id") REFERENCES "provider_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "business_wallets" ADD CONSTRAINT "business_wallets_business_account_id_fkey" FOREIGN KEY ("business_account_id") REFERENCES "business_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_allocations" ADD CONSTRAINT "wallet_allocations_business_wallet_id_fkey" FOREIGN KEY ("business_wallet_id") REFERENCES "business_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_allocations" ADD CONSTRAINT "wallet_allocations_provider_topup_id_fkey" FOREIGN KEY ("provider_topup_id") REFERENCES "provider_topups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_allocations" ADD CONSTRAINT "wallet_allocations_allocated_by_user_id_fkey" FOREIGN KEY ("allocated_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_reservations" ADD CONSTRAINT "wallet_reservations_business_wallet_id_fkey" FOREIGN KEY ("business_wallet_id") REFERENCES "business_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_reservations" ADD CONSTRAINT "wallet_reservations_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wallet_transactions" ADD CONSTRAINT "wallet_transactions_business_wallet_id_fkey" FOREIGN KEY ("business_wallet_id") REFERENCES "business_wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_ledger_transaction_id_fkey" FOREIGN KEY ("ledger_transaction_id") REFERENCES "ledger_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_ledger_account_id_fkey" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_reconciliations" ADD CONSTRAINT "ledger_reconciliations_ledger_account_id_fkey" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_cancellation_request_id_fkey" FOREIGN KEY ("cancellation_request_id") REFERENCES "cancellation_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_flight_change_request_id_fkey" FOREIGN KEY ("flight_change_request_id") REFERENCES "flight_change_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pricing_rules" ADD CONSTRAINT "pricing_rules_business_account_id_fkey" FOREIGN KEY ("business_account_id") REFERENCES "business_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_provider_logs" ADD CONSTRAINT "booking_provider_logs_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_tickets" ADD CONSTRAINT "support_tickets_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancellation_requests" ADD CONSTRAINT "cancellation_requests_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flight_change_requests" ADD CONSTRAINT "flight_change_requests_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "schedule_changes" ADD CONSTRAINT "schedule_changes_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
