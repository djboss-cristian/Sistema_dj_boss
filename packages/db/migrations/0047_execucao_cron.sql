-- Rate limit dos crons: no banco, não só na memória de um processo.
-- Cada rota (/api/avisos/enviar, /api/bancos/sincronizar, /api/lixeira/limpar) grava
-- um registro (segredo, minuto) e recusa se já houver um para o minuto atual.
-- RLS ligado: todo acesso passa pelo servidor da aplicação; a API pública do Supabase não toca esta tabela.
CREATE TABLE "execucao_cron" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "segredo" text NOT NULL,
    "minuto" timestamp with time zone NOT NULL,
    "executado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "execucao_cron_segredo_minuto_idx" ON "execucao_cron" ("segredo", "minuto");
--> statement-breakpoint
ALTER TABLE "execucao_cron" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER auditar_execucao_cron AFTER INSERT OR UPDATE OR DELETE ON execucao_cron FOR EACH ROW EXECUTE FUNCTION auditar();
