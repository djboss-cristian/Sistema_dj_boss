-- Ajuste de comissão só com a base: forma e valor ficam nulos e a venda segue o padrão atual do vendedor.
-- Aditiva: as linhas existentes continuam com forma e valor preenchidos.
ALTER TABLE "comissao_venda" ALTER COLUMN "forma" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "comissao_venda" ALTER COLUMN "valor" DROP NOT NULL;
--> statement-breakpoint
ALTER TABLE "comissao_venda" DROP CONSTRAINT "comissao_venda_valor";
--> statement-breakpoint
ALTER TABLE "comissao_venda" ADD CONSTRAINT "comissao_venda_valor" CHECK ("comissao_venda"."valor" is null or ("comissao_venda"."valor" >= 0 and ("comissao_venda"."forma" = 'fixo' or "comissao_venda"."valor" <= 10000)));
--> statement-breakpoint
ALTER TABLE "comissao_venda" ADD CONSTRAINT "comissao_venda_regra_inteira" CHECK (("comissao_venda"."forma" is null) = ("comissao_venda"."valor" is null));
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
