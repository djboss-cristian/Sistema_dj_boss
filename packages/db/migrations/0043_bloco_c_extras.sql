-- Bloco C (Extras): regras de categoria, modelos de relatório, acerto do show, links públicos, mensagens prontas e datas livres. Aditiva: nada é apagado nem renomeado.
CREATE TABLE "regra_categoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escopo" "escopo_financeiro" NOT NULL,
	"texto" text NOT NULL,
	"categoria_id" uuid NOT NULL,
	"subcategoria_id" uuid,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"apagado_em" timestamp with time zone,
	CONSTRAINT "regra_categoria_texto" CHECK (length(trim("regra_categoria"."texto")) > 0)
);
--> statement-breakpoint
CREATE TABLE "modelo_relatorio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"relatorio" text NOT NULL,
	"parametros" jsonb NOT NULL,
	"enviar_email" boolean DEFAULT false NOT NULL,
	"emails" text[] DEFAULT '{}'::text[] NOT NULL,
	"ultimo_envio" date,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"apagado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "acerto_show" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"extras_centavos" bigint DEFAULT 0 NOT NULL,
	"descontos_centavos" bigint DEFAULT 0 NOT NULL,
	"reembolso_centavos" bigint DEFAULT 0 NOT NULL,
	"observacao" text,
	"extras_lancamento_id" uuid,
	"descontos_lancamento_id" uuid,
	"reembolso_lancamento_id" uuid,
	"registrado_por" uuid NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone,
	CONSTRAINT "acerto_show_evento_id_unique" UNIQUE("evento_id"),
	CONSTRAINT "acerto_show_valores" CHECK ("acerto_show"."extras_centavos" >= 0 and "acerto_show"."descontos_centavos" >= 0 and "acerto_show"."reembolso_centavos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "roteiro_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"token" varchar(64) NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogado_em" timestamp with time zone,
	"gerado_por" uuid NOT NULL,
	"gerado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "roteiro_link_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "agenda_link" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"token" varchar(64) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"revogado_em" timestamp with time zone,
	CONSTRAINT "agenda_link_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "modelo_mensagem" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"texto" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"apagado_em" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "mensagem_enviada" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"negociacao_id" uuid,
	"evento_id" uuid,
	"modelo_id" uuid,
	"texto" text NOT NULL,
	"telefone" varchar(13) NOT NULL,
	"enviado_por" uuid NOT NULL,
	"enviado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "link_datas_livres" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token" varchar(64) NOT NULL,
	"meses" text[] NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"desativado_em" timestamp with time zone,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_datas_livres_token_unique" UNIQUE("token"),
	CONSTRAINT "link_datas_livres_meses" CHECK (cardinality("link_datas_livres"."meses") between 1 and 12)
);
--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "proxima_atividade" text;
--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "proxima_atividade_em" date;
--> statement-breakpoint
ALTER TABLE "regra_categoria" ADD CONSTRAINT "regra_categoria_categoria_id_categoria_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categoria"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "regra_categoria" ADD CONSTRAINT "regra_categoria_subcategoria_id_subcategoria_id_fk" FOREIGN KEY ("subcategoria_id") REFERENCES "public"."subcategoria"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "regra_categoria" ADD CONSTRAINT "regra_categoria_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "modelo_relatorio" ADD CONSTRAINT "modelo_relatorio_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acerto_show" ADD CONSTRAINT "acerto_show_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acerto_show" ADD CONSTRAINT "acerto_show_extras_lancamento_id_lancamento_id_fk" FOREIGN KEY ("extras_lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acerto_show" ADD CONSTRAINT "acerto_show_descontos_lancamento_id_lancamento_id_fk" FOREIGN KEY ("descontos_lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acerto_show" ADD CONSTRAINT "acerto_show_reembolso_lancamento_id_lancamento_id_fk" FOREIGN KEY ("reembolso_lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acerto_show" ADD CONSTRAINT "acerto_show_registrado_por_usuario_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "acerto_show" ADD CONSTRAINT "acerto_show_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "roteiro_link" ADD CONSTRAINT "roteiro_link_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "roteiro_link" ADD CONSTRAINT "roteiro_link_gerado_por_usuario_id_fk" FOREIGN KEY ("gerado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "agenda_link" ADD CONSTRAINT "agenda_link_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "modelo_mensagem" ADD CONSTRAINT "modelo_mensagem_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mensagem_enviada" ADD CONSTRAINT "mensagem_enviada_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mensagem_enviada" ADD CONSTRAINT "mensagem_enviada_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mensagem_enviada" ADD CONSTRAINT "mensagem_enviada_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mensagem_enviada" ADD CONSTRAINT "mensagem_enviada_modelo_id_modelo_mensagem_id_fk" FOREIGN KEY ("modelo_id") REFERENCES "public"."modelo_mensagem"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "mensagem_enviada" ADD CONSTRAINT "mensagem_enviada_enviado_por_usuario_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "link_datas_livres" ADD CONSTRAINT "link_datas_livres_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "regra_categoria_escopo_texto" ON "regra_categoria" USING btree ("escopo",lower("texto")) WHERE "regra_categoria"."apagado_em" is null;
--> statement-breakpoint
CREATE INDEX "mensagem_enviada_cliente" ON "mensagem_enviada" USING btree ("cliente_id");
--> statement-breakpoint
CREATE INDEX "roteiro_link_evento" ON "roteiro_link" USING btree ("evento_id");
--> statement-breakpoint
CREATE INDEX "agenda_link_usuario" ON "agenda_link" USING btree ("usuario_id");
--> statement-breakpoint
CREATE TRIGGER auditar_regra_categoria AFTER INSERT OR UPDATE OR DELETE ON regra_categoria FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_modelo_relatorio AFTER INSERT OR UPDATE OR DELETE ON modelo_relatorio FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_acerto_show AFTER INSERT OR UPDATE OR DELETE ON acerto_show FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_roteiro_link AFTER INSERT OR UPDATE OR DELETE ON roteiro_link FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_agenda_link AFTER INSERT OR UPDATE OR DELETE ON agenda_link FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_modelo_mensagem AFTER INSERT OR UPDATE OR DELETE ON modelo_mensagem FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_link_datas_livres AFTER INSERT OR UPDATE OR DELETE ON link_datas_livres FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
