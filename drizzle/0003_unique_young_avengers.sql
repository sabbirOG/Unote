CREATE TABLE "university_departments" (
	"university_id" integer NOT NULL,
	"department_id" integer NOT NULL,
	CONSTRAINT "university_departments_university_id_department_id_pk" PRIMARY KEY("university_id","department_id")
);
--> statement-breakpoint
ALTER TABLE "university_departments" ADD CONSTRAINT "university_departments_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "university_departments" ADD CONSTRAINT "university_departments_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE cascade ON UPDATE no action;