CREATE TABLE "creatures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" uuid NOT NULL UNIQUE,
	"hatch_number" integer UNIQUE GENERATED ALWAYS AS IDENTITY (sequence name "creatures_hatch_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL UNIQUE,
	"seed" text NOT NULL,
	"genes" jsonb NOT NULL,
	"dna_key" text NOT NULL UNIQUE,
	"nudge_genres" jsonb DEFAULT '[]' NOT NULL,
	"stage" text DEFAULT 'hatchling' NOT NULL,
	"hatched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "games" (
	"appid" text PRIMARY KEY,
	"name" text NOT NULL,
	"tags" jsonb DEFAULT '[]' NOT NULL,
	"store_genres" jsonb,
	"genres" jsonb NOT NULL,
	"theme" text NOT NULL,
	"endless" boolean NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "library_entries" (
	"user_id" uuid,
	"appid" text,
	"playtime_minutes" integer NOT NULL,
	"achievements_unlocked" integer,
	"achievements_total" integer,
	"last_played_at" timestamp with time zone,
	"started" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "library_entries_pkey" PRIMARY KEY("user_id","appid")
);
--> statement-breakpoint
CREATE TABLE "steam_accounts" (
	"user_id" uuid PRIMARY KEY,
	"steam_id" text NOT NULL UNIQUE,
	"persona_name" text,
	"avatar_url" text,
	"visibility" text DEFAULT 'unknown' NOT NULL,
	"demo_library" boolean DEFAULT false NOT NULL,
	"linked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_synced_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"email" text NOT NULL UNIQUE,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "creatures" ADD CONSTRAINT "creatures_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "library_entries" ADD CONSTRAINT "library_entries_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "library_entries" ADD CONSTRAINT "library_entries_appid_games_appid_fkey" FOREIGN KEY ("appid") REFERENCES "games"("appid");--> statement-breakpoint
ALTER TABLE "steam_accounts" ADD CONSTRAINT "steam_accounts_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;