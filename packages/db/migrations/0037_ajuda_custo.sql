-- Ajuda de custo do show: parte do valor total que não é cachê artístico (a comissão da agência não incide sobre ela).
-- O cachê do show (cache_centavos) continua sendo o valor total da data: os shows antigos ficam com ajuda 0.
-- O valor novo do enum só pode ser usado depois de gravado: nada nesta migração usa 'ajuda'.
ALTER TYPE "public"."origem_evento" ADD VALUE IF NOT EXISTS 'ajuda';
--> statement-breakpoint
ALTER TABLE "evento" ADD COLUMN "ajuda_custo_centavos" bigint DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_ajuda_custo" CHECK ("evento"."ajuda_custo_centavos" >= 0 and ("evento"."cache_centavos" is null or "evento"."ajuda_custo_centavos" < "evento"."cache_centavos"));
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
