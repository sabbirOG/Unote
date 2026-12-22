ALTER TABLE "notebooks" ADD COLUMN "university_id" integer;--> statement-breakpoint
ALTER TABLE "notebooks" ADD CONSTRAINT "notebooks_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notebooks_university_idx" ON "notebooks" USING btree ("university_id");--> statement-breakpoint
UPDATE "notebooks" SET "university_id" = "profiles"."university_id" FROM "profiles" WHERE "profiles"."user_id" = "notebooks"."owner_id";