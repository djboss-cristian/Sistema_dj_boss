-- Saude financeira e score de credito (PF/PJ do proprio titular).
-- Score: historico imutavel das consultas do titular. Indicadores: retrato mensal.
-- Planos: sugestoes do consultor de IA, aceitas/descartadas uma a uma (nada financeiro executa).
CREATE TYPE "public"."fonte_score" AS ENUM('manual', 'integracao_oficial', 'documento');
--> statement-breakpoint
CREATE TABLE "score_credito" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "escopo" "escopo_financeiro" NOT NULL,
    "titular_id" uuid NOT NULL,
    "documento" varchar(14) NOT NULL,
    "pontuacao" integer NOT NULL,
    "escala_minima" integer,
    "escala_maxima" integer,
    "informacoes_oficiais" text,
    "data_consulta" date NOT NULL,
    "fonte" "fonte_score" DEFAULT 'manual' NOT NULL,
    "fonte_detalhe" text,
    "observacoes" text,
    "documento_caminho" text,
    "criado_por" uuid NOT NULL,
    "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "score_credito_titular_id_usuario_id_fk" FOREIGN KEY ("titular_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "score_credito_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "score_credito_pontuacao" CHECK ("score_credito"."pontuacao" >= 0),
    CONSTRAINT "score_credito_escala" CHECK ("score_credito"."escala_minima" is null or "score_credito"."escala_maxima" is null or "score_credito"."escala_minima" < "score_credito"."escala_maxima"),
    CONSTRAINT "score_credito_documento" CHECK ("score_credito"."documento" ~ '^[0-9]{11}$' or "score_credito"."documento" ~ '^[0-9]{14}$')
);
--> statement-breakpoint
CREATE INDEX "score_credito_titular" ON "score_credito" USING btree ("titular_id","escopo","data_consulta");
--> statement-breakpoint
CREATE UNIQUE INDEX "score_credito_dia" ON "score_credito" USING btree ("titular_id","escopo","documento","data_consulta");
--> statement-breakpoint
CREATE TABLE "saude_financeira_historico" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "escopo" "escopo_financeiro" NOT NULL,
    "competencia" date NOT NULL,
    "saldo_centavos" bigint NOT NULL,
    "gasto_medio_centavos" bigint NOT NULL,
    "folego_decimos" integer,
    "nivel" text NOT NULL,
    "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "saude_historico_nivel" CHECK ("saude_financeira_historico"."nivel" in ('critico', 'atencao', 'bom')),
    CONSTRAINT "saude_historico_folego" CHECK ("saude_financeira_historico"."folego_decimos" is null or "saude_financeira_historico"."folego_decimos" >= 0),
    CONSTRAINT "saude_historico_mes" UNIQUE("escopo","competencia")
);
--> statement-breakpoint
CREATE TABLE "plano_melhoria" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "escopo" "escopo_financeiro" NOT NULL,
    "titular_id" uuid NOT NULL,
    "titulo" text NOT NULL,
    "dias" integer NOT NULL,
    "inicio" date NOT NULL,
    "situacao" text DEFAULT 'aceito' NOT NULL,
    "criado_por" uuid NOT NULL,
    "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "plano_melhoria_titular_id_usuario_id_fk" FOREIGN KEY ("titular_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "plano_melhoria_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "plano_melhoria_dias" CHECK ("plano_melhoria"."dias" in (30, 60, 90)),
    CONSTRAINT "plano_melhoria_situacao" CHECK ("plano_melhoria"."situacao" in ('aceito', 'descartado', 'concluido'))
);
--> statement-breakpoint
CREATE INDEX "plano_melhoria_titular" ON "plano_melhoria" USING btree ("titular_id","escopo");
--> statement-breakpoint
CREATE TABLE "plano_melhoria_acao" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "plano_id" uuid NOT NULL,
    "ordem" integer DEFAULT 0 NOT NULL,
    "problema" text NOT NULL,
    "evidencia" text NOT NULL,
    "impacto" text NOT NULL,
    "acao" text NOT NULL,
    "prioridade" text DEFAULT 'media' NOT NULL,
    "prazo_sugerido" date,
    "acompanhamento" text NOT NULL,
    "situacao" text DEFAULT 'pendente' NOT NULL,
    "feito_em" timestamp with time zone,
    "criado_em" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "plano_melhoria_acao_plano_id_plano_melhoria_id_fk" FOREIGN KEY ("plano_id") REFERENCES "public"."plano_melhoria"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "plano_acao_prioridade" CHECK ("plano_melhoria_acao"."prioridade" in ('alta', 'media', 'baixa')),
    CONSTRAINT "plano_acao_situacao" CHECK ("plano_melhoria_acao"."situacao" in ('pendente', 'feita', 'descartada'))
);
--> statement-breakpoint
CREATE INDEX "plano_acao_plano" ON "plano_melhoria_acao" USING btree ("plano_id");
--> statement-breakpoint
ALTER TABLE "score_credito" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "saude_financeira_historico" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plano_melhoria" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "plano_melhoria_acao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER auditar_score_credito AFTER INSERT OR UPDATE OR DELETE ON score_credito FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_plano_melhoria AFTER INSERT OR UPDATE OR DELETE ON plano_melhoria FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_plano_melhoria_acao AFTER INSERT OR UPDATE OR DELETE ON plano_melhoria_acao FOR EACH ROW EXECUTE FUNCTION auditar();
