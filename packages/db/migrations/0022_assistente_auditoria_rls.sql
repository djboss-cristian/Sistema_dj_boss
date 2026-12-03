-- Auditoria para tabelas do assistente (Fase 8)
CREATE TRIGGER auditar_assistente_registro AFTER INSERT ON assistente_registro FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_limite_mensal_assistente AFTER INSERT OR UPDATE ON limite_mensal_assistente FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint

-- RLS já está habilitado globalmente via 0002_rls.sql e 0021_petite_gamora.sql
-- Não há políticas de acesso direto: o servidor controla via application logic (executarComo + tem())
-- Apenas o dono (admin) pode ler assistente_registro e limite_mensal_assistente via UI de admin