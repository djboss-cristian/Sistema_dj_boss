-- Regras da ficha de produção (Fase 4) aplicadas no próprio banco.

-- Nada da ficha é apagado: contatos, itens de checklist e anexos ficam marcados como removidos;
-- versões do PDF ficam guardadas (o link é revogado, não apagado).
CREATE TRIGGER ficha_sem_exclusao BEFORE DELETE ON ficha FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER ficha_secao_sem_exclusao BEFORE DELETE ON ficha_secao FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER ficha_campo_sem_exclusao BEFORE DELETE ON ficha_campo FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER ficha_contato_sem_exclusao BEFORE DELETE ON ficha_contato FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER ficha_checklist_sem_exclusao BEFORE DELETE ON ficha_checklist FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER ficha_anexo_sem_exclusao BEFORE DELETE ON ficha_anexo FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER ficha_documento_sem_exclusao BEFORE DELETE ON ficha_documento FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint

-- Auditoria: quem fez, quando e o quê.
CREATE TRIGGER auditar_ficha AFTER INSERT OR UPDATE OR DELETE ON ficha FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_ficha_secao AFTER INSERT OR UPDATE OR DELETE ON ficha_secao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_ficha_campo AFTER INSERT OR UPDATE OR DELETE ON ficha_campo FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_ficha_contato AFTER INSERT OR UPDATE OR DELETE ON ficha_contato FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_ficha_checklist AFTER INSERT OR UPDATE OR DELETE ON ficha_checklist FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_ficha_anexo AFTER INSERT OR UPDATE OR DELETE ON ficha_anexo FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_ficha_documento AFTER INSERT OR UPDATE OR DELETE ON ficha_documento FOR EACH ROW EXECUTE FUNCTION auditar();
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
