ALTER TYPE "public"."modulo" ADD VALUE 'assistente';
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;