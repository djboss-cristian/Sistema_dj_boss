-- Filtro salvo ganha a tela dona (crm ou explorar). Os que já existem são do CRM. Só acrescenta.
ALTER TABLE "filtro_salvo" ADD COLUMN "tela" text DEFAULT 'crm' NOT NULL;
--> statement-breakpoint
ALTER TABLE "filtro_salvo" DROP CONSTRAINT "filtro_salvo_nome";
--> statement-breakpoint
ALTER TABLE "filtro_salvo" ADD CONSTRAINT "filtro_salvo_nome" UNIQUE("usuario_id","tela","nome");
--> statement-breakpoint
ALTER TABLE "filtro_salvo" ADD CONSTRAINT "filtro_salvo_tela" CHECK ("filtro_salvo"."tela" in ('crm', 'explorar'));
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
