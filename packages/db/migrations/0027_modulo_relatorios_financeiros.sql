-- Relatórios financeiros viram um módulo próprio (separado dos Relatórios comerciais).
-- Fica numa migração só dele: o valor novo do enum só pode ser usado depois de gravado.
ALTER TYPE "public"."modulo" ADD VALUE IF NOT EXISTS 'relatorios_financeiros';
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
