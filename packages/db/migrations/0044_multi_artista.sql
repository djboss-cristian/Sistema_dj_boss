-- Pivot multi-artista (item 45): regime tributário por artista, tipo de pessoa, artista no evento.
DO $$ BEGIN
  CREATE TYPE "public"."regime_tributario" AS ENUM('mei', 'simples_nacional', 'lucro_presumido', 'lucro_real');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."tipo_pessoa_crm" AS ENUM('artista', 'vendedor', 'equipe', 'socio');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
--> statement-breakpoint
ALTER TABLE "pessoa" ADD COLUMN IF NOT EXISTS "regime_tributario" "regime_tributario";
--> statement-breakpoint
ALTER TABLE "pessoa" ADD COLUMN IF NOT EXISTS "documento" varchar(14);
--> statement-breakpoint
ALTER TABLE "pessoa" ADD COLUMN IF NOT EXISTS "percentual_agencia_bp" integer;
--> statement-breakpoint
ALTER TABLE "pessoa" ADD COLUMN IF NOT EXISTS "tipo_pessoa" "tipo_pessoa_crm";
--> statement-breakpoint
ALTER TABLE "evento" ADD COLUMN IF NOT EXISTS "artista_id" uuid;
--> statement-breakpoint
ALTER TABLE "pessoa" ADD CONSTRAINT "pessoa_documento" CHECK ("pessoa"."documento" is null or "pessoa"."documento" ~ '^[0-9]{11,14}$');
--> statement-breakpoint
ALTER TABLE "pessoa" ADD CONSTRAINT "pessoa_percentual_agencia" CHECK ("pessoa"."percentual_agencia_bp" is null or ("pessoa"."percentual_agencia_bp" between 0 and 10000));
--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_artista_id_pessoa_id_fk" FOREIGN KEY ("artista_id") REFERENCES "public"."pessoa"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "evento_artista" ON "evento" USING btree ("artista_id");
