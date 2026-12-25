CREATE TABLE "guest_votes" (
	"id" serial PRIMARY KEY NOT NULL,
	"device" text NOT NULL,
	"note_id" uuid,
	"comment_id" integer,
	"value" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "comment_votes" ADD COLUMN "device" text;--> statement-breakpoint
ALTER TABLE "likes" ADD COLUMN "device" text;--> statement-breakpoint
ALTER TABLE "guest_votes" ADD CONSTRAINT "guest_votes_note_id_notes_id_fk" FOREIGN KEY ("note_id") REFERENCES "public"."notes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_votes" ADD CONSTRAINT "guest_votes_comment_id_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."comments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "guest_votes_note_uq" ON "guest_votes" USING btree ("note_id","device");--> statement-breakpoint
CREATE UNIQUE INDEX "guest_votes_comment_uq" ON "guest_votes" USING btree ("comment_id","device");--> statement-breakpoint
CREATE UNIQUE INDEX "comment_votes_device_uq" ON "comment_votes" USING btree ("device","comment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "likes_device_uq" ON "likes" USING btree ("device","note_id");