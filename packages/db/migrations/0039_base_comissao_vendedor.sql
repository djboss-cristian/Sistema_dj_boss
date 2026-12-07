-- Base da comissão do vendedor por venda: cachê artístico (valor total − ajuda de custo) ou valor total.
-- Aditiva: as vendas ajustadas antes ficam com 'artistico'. Shows antigos têm ajuda 0, então a comissão não muda.
-- O tipo é novo (CREATE TYPE), por isso pode ser usado já nesta migração.
CREATE TYPE "public"."base_comissao_vendedor" AS ENUM('artistico', 'total');
--> statement-breakpoint
ALTER TABLE "comissao_venda" ADD COLUMN "base" "base_comissao_vendedor" DEFAULT 'artistico' NOT NULL;
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
