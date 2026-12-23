ALTER TABLE "pads" ADD COLUMN "owner" text;--> statement-breakpoint
ALTER TABLE "pads" ADD COLUMN "revoked" boolean DEFAULT false NOT NULL;