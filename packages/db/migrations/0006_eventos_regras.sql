-- Regras de eventos e repasses (Fase 3) aplicadas no próprio banco.

-- Evento e repasse nunca são apagados: evento é cancelado (cinza) com motivo; repasse é cancelado com motivo.
CREATE TRIGGER evento_sem_exclusao BEFORE DELETE ON evento FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER repasse_sem_exclusao BEFORE DELETE ON repasse FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint

-- Auditoria: quem fez, quando e o quê.
CREATE TRIGGER auditar_evento AFTER INSERT OR UPDATE OR DELETE ON evento FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_evento_equipe AFTER INSERT OR UPDATE OR DELETE ON evento_equipe FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_deslocamento AFTER INSERT OR UPDATE OR DELETE ON deslocamento FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_repasse AFTER INSERT OR UPDATE OR DELETE ON repasse FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint

-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END;
$$;
