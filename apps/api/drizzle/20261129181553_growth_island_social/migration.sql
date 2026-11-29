CREATE TABLE "finish_claims" (
	"user_id" uuid,
	"appid" text,
	"claimed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finish_claims_pkey" PRIMARY KEY("user_id","appid")
);
--> statement-breakpoint
CREATE TABLE "friends" (
	"user_id" uuid,
	"creature_id" uuid,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "friends_pkey" PRIMARY KEY("user_id","creature_id")
);
--> statement-breakpoint
CREATE TABLE "growth_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"key" text NOT NULL,
	"kind" text NOT NULL,
	"appid" text,
	"genres" jsonb NOT NULL,
	"theme" text,
	"source" text NOT NULL,
	"weight" real NOT NULL,
	"history" boolean NOT NULL,
	"rewarded" boolean DEFAULT true NOT NULL,
	"data" jsonb DEFAULT '{}' NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "growth_events_user_key" UNIQUE("user_id","key")
);
--> statement-breakpoint
CREATE TABLE "island_objects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ref" text NOT NULL,
	"x" integer NOT NULL,
	"y" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "manual_games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"genres" jsonb NOT NULL,
	"theme" text NOT NULL,
	"hours" integer DEFAULT 0 NOT NULL,
	"finished" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wildcard_assignments" (
	"user_id" uuid,
	"theme" text,
	"credits" integer NOT NULL,
	CONSTRAINT "wildcard_assignments_pkey" PRIMARY KEY("user_id","theme")
);
--> statement-breakpoint
ALTER TABLE "creatures" ADD COLUMN "stage_seen" text DEFAULT 'hatchling' NOT NULL;--> statement-breakpoint
ALTER TABLE "creatures" ADD COLUMN "stage_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "creatures" ADD COLUMN "equipped" jsonb DEFAULT '{}' NOT NULL;--> statement-breakpoint
CREATE INDEX "growth_events_user" ON "growth_events" ("user_id");--> statement-breakpoint
CREATE INDEX "island_objects_user" ON "island_objects" ("user_id");--> statement-breakpoint
ALTER TABLE "finish_claims" ADD CONSTRAINT "finish_claims_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "friends" ADD CONSTRAINT "friends_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "friends" ADD CONSTRAINT "friends_creature_id_creatures_id_fkey" FOREIGN KEY ("creature_id") REFERENCES "creatures"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "growth_events" ADD CONSTRAINT "growth_events_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "island_objects" ADD CONSTRAINT "island_objects_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "manual_games" ADD CONSTRAINT "manual_games_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "wildcard_assignments" ADD CONSTRAINT "wildcard_assignments_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;