ALTER TABLE "notes" ADD COLUMN "announced_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "password_resets" ADD COLUMN "email" text;--> statement-breakpoint
CREATE INDEX "comments_user_idx" ON "comments" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "comments_parent_idx" ON "comments" USING btree ("parent_id");--> statement-breakpoint
-- Everything public so far, and whatever followers already heard of, counts as announced.
UPDATE "notes" SET "announced_at" = "created_at" WHERE "status" = 'approved' OR EXISTS (SELECT 1 FROM "notifications" n WHERE n."kind" = 'upload' AND n."link" = '/notes/' || "notes"."slug");
