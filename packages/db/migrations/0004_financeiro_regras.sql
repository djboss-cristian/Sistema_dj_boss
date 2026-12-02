-- Regras do financeiro (Fase 2) aplicadas no próprio banco.

-- Nada do financeiro é excluído fisicamente: cancelar com motivo ou desativar.
CREATE TRIGGER lancamento_sem_exclusao BEFORE DELETE ON lancamento FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER fatura_sem_exclusao BEFORE DELETE ON fatura FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER despesa_modelo_sem_exclusao BEFORE DELETE ON despesa_modelo FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER categoria_sem_exclusao BEFORE DELETE ON categoria FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER subcategoria_sem_exclusao BEFORE DELETE ON subcategoria FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER anexo_sem_exclusao BEFORE DELETE ON anexo FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint

-- Lançamento cancelado não volta a valer: o histórico fica como foi.
CREATE FUNCTION cancelamento_definitivo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'cancelado' AND NEW.status <> 'cancelado' THEN
    RAISE EXCEPTION 'Lançamento cancelado não pode ser reativado. Faça um novo lançamento.';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER lancamento_cancelamento_definitivo BEFORE UPDATE ON lancamento FOR EACH ROW EXECUTE FUNCTION cancelamento_definitivo();
--> statement-breakpoint

-- Auditoria: quem fez, quando e o quê, em todas as tabelas novas.
CREATE TRIGGER auditar_categoria AFTER INSERT OR UPDATE OR DELETE ON categoria FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_subcategoria AFTER INSERT OR UPDATE OR DELETE ON subcategoria FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_despesa_modelo AFTER INSERT OR UPDATE OR DELETE ON despesa_modelo FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_fatura AFTER INSERT OR UPDATE OR DELETE ON fatura FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_lancamento AFTER INSERT OR UPDATE OR DELETE ON lancamento FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_lancamento_divisao AFTER INSERT OR UPDATE OR DELETE ON lancamento_divisao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_orcamento AFTER INSERT OR UPDATE OR DELETE ON orcamento FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_anexo AFTER INSERT OR UPDATE OR DELETE ON anexo FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_etiqueta AFTER INSERT OR UPDATE OR DELETE ON etiqueta FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_lancamento_etiqueta AFTER INSERT OR UPDATE OR DELETE ON lancamento_etiqueta FOR EACH ROW EXECUTE FUNCTION auditar();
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
