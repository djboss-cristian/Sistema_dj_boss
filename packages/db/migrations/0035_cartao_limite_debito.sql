-- Cartão: limite com alerta e conta do débito. Só acrescenta colunas.
ALTER TABLE "cartao" ADD COLUMN "limite_centavos" bigint;
--> statement-breakpoint
ALTER TABLE "cartao" ADD COLUMN "alerta_limite_pct" integer DEFAULT 80 NOT NULL;
--> statement-breakpoint
ALTER TABLE "cartao" ADD COLUMN "conta_debito_id" uuid;
--> statement-breakpoint
ALTER TABLE "cartao" ADD CONSTRAINT "cartao_conta_debito_id_conta_id_fk" FOREIGN KEY ("conta_debito_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cartao" ADD CONSTRAINT "cartao_limite_positivo" CHECK ("cartao"."limite_centavos" is null or "cartao"."limite_centavos" > 0);
--> statement-breakpoint
ALTER TABLE "cartao" ADD CONSTRAINT "cartao_alerta_limite" CHECK ("cartao"."alerta_limite_pct" between 1 and 100);
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
