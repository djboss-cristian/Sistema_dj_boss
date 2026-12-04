-- Desconectar aparelho: o administrador marca o aparelho como revogado; a sessão dele encerra na próxima requisição.
ALTER TABLE "dispositivo" ADD COLUMN "revogado_em" timestamp with time zone;
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
