CREATE TABLE IF NOT EXISTS "settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "transfers" ALTER COLUMN "receive_amount" SET DATA TYPE numeric(18, 2);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "credit_cents" integer;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "commission_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "transfers" ADD COLUMN "processing_cents" integer DEFAULT 0 NOT NULL;