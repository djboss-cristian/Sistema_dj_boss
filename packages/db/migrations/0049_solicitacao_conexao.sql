-- Solicitacao e aprovacao de conexoes bancarias adicionais (comando mestre, Fase 4 / secao 14).
-- O administrador decide no painel autenticado; o e-mail so leva o aviso, nunca aprova.
-- Historico completo: nada e apagado, cada decisao fica na linha (e na auditoria).
CREATE TABLE "solicitacao_conexao" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "solicitante_id" uuid NOT NULL,
    "titular_id" uuid NOT NULL,
    "escopo" "escopo_financeiro" NOT NULL,
    "quantidade" integer NOT NULL,
    "justificativa" text NOT NULL,
    "situacao" text DEFAULT 'pendente' NOT NULL,
    "decidido_por" uuid,
    "decidido_em" timestamp with time zone,
    "motivo_decisao" text,
    "validade_dias" integer,
    "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "solicitacao_conexao_solicitante_id_usuario_id_fk" FOREIGN KEY ("solicitante_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "solicitacao_conexao_titular_id_usuario_id_fk" FOREIGN KEY ("titular_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "solicitacao_conexao_decidido_por_usuario_id_fk" FOREIGN KEY ("decidido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "solicitacao_conexao_quantidade" CHECK ("solicitacao_conexao"."quantidade" > 0),
    CONSTRAINT "solicitacao_conexao_situacao" CHECK ("solicitacao_conexao"."situacao" in ('pendente', 'aprovada', 'recusada', 'revogada')),
    CONSTRAINT "solicitacao_conexao_validade" CHECK ("solicitacao_conexao"."validade_dias" is null or "solicitacao_conexao"."validade_dias" > 0)
);
--> statement-breakpoint
CREATE INDEX "solicitacao_conexao_situacao" ON "solicitacao_conexao" ("situacao");
--> statement-breakpoint
CREATE INDEX "solicitacao_conexao_titular" ON "solicitacao_conexao" ("titular_id");
--> statement-breakpoint
ALTER TABLE "solicitacao_conexao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER auditar_solicitacao_conexao AFTER INSERT OR UPDATE OR DELETE ON solicitacao_conexao FOR EACH ROW EXECUTE FUNCTION auditar();
