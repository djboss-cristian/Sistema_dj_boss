-- Todo acesso a dados passa pelo servidor da aplicação, que aplica permissões e carteiras.
-- A API pública do Supabase (papéis anon e authenticated) não lê nem grava nada:
-- RLS ligado em todas as tabelas, sem nenhuma política liberando acesso.
-- Tabelas criadas em migrações futuras também precisam de RLS (o teste rls.test.ts confere).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END;
$$;
