ALTER TABLE "articles" ADD COLUMN "publisher_name" varchar(180);--> statement-breakpoint
ALTER TABLE "articles" ADD COLUMN "publisher_url" text;--> statement-breakpoint
ALTER TABLE "ingestion_runs" ADD COLUMN "articles_duplicated" integer DEFAULT 0 NOT NULL;