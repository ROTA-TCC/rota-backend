CREATE TYPE "public"."SubscriptionStatus" AS ENUM('PENDING', 'ACTIVE', 'CANCELLED', 'EXPIRED');--> statement-breakpoint
ALTER TYPE "public"."TransactionStatus" ADD VALUE 'FAILED' BEFORE 'CANCELLED';--> statement-breakpoint
CREATE TABLE "PaymentEvent" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"provider" text DEFAULT 'ABACATEPAY' NOT NULL,
	"subscriptionId" text,
	"payload" jsonb,
	"processedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "Subscription" (
	"id" text PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"userId" text NOT NULL,
	"plan" "Plan" NOT NULL,
	"status" "SubscriptionStatus" DEFAULT 'PENDING' NOT NULL,
	"provider" text DEFAULT 'ABACATEPAY' NOT NULL,
	"externalId" text NOT NULL,
	"providerCheckoutId" text,
	"providerSubscriptionId" text,
	"providerCustomerId" text,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'BRL' NOT NULL,
	"interval" text DEFAULT 'MONTHLY' NOT NULL,
	"trialDays" integer,
	"trialEndsAt" timestamp,
	"currentPeriodStart" timestamp,
	"currentPeriodEnd" timestamp,
	"nextChargeAt" timestamp,
	"checkoutUrl" text,
	"cancelAtPeriodEnd" boolean DEFAULT false NOT NULL,
	"canceledAt" timestamp,
	"cancelledDueTo" text,
	"cancelPolicy" text,
	"lastPaymentFailedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "Subscription_externalId_unique" UNIQUE("externalId"),
	CONSTRAINT "Subscription_providerCheckoutId_unique" UNIQUE("providerCheckoutId"),
	CONSTRAINT "Subscription_providerSubscriptionId_unique" UNIQUE("providerSubscriptionId")
);
--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "subscriptionId" text;--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "provider" text DEFAULT 'ABACATEPAY' NOT NULL;--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "providerPaymentId" text;--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "paidAt" timestamp;--> statement-breakpoint
ALTER TABLE "Transaction" ADD COLUMN "receiptUrl" text;--> statement-breakpoint
ALTER TABLE "User" ADD COLUMN "billingCustomerId" text;--> statement-breakpoint
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_userId_User_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."User"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "Subscription_user_active_unique" ON "Subscription" USING btree ("userId") WHERE "Subscription"."status" = 'ACTIVE';--> statement-breakpoint
CREATE INDEX "Subscription_userId_index" ON "Subscription" USING btree ("userId");--> statement-breakpoint
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_subscriptionId_Subscription_id_fk" FOREIGN KEY ("subscriptionId") REFERENCES "public"."Subscription"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_providerPaymentId_unique" UNIQUE("providerPaymentId");