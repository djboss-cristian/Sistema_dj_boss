CREATE TYPE "public"."etapa_negociacao" AS ENUM('lead', 'qualificado', 'proposta', 'negociacao', 'fechado', 'perdido');--> statement-breakpoint
CREATE TYPE "public"."origem_lead" AS ENUM('formulario', 'indicacao', 'instagram', 'whatsapp', 'prospeccao', 'outro');--> statement-breakpoint
CREATE TABLE "envio_publico" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"chave" varchar(64) NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hold" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"data" date NOT NULL,
	"validade" date NOT NULL,
	"situacao" varchar(10) DEFAULT 'ativo' NOT NULL,
	"motivo_liberacao" text,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone,
	CONSTRAINT "hold_situacao" CHECK ("hold"."situacao" in ('ativo', 'liberado', 'convertido')),
	CONSTRAINT "hold_validade" CHECK ("hold"."validade" <= "hold"."data")
);
--> statement-breakpoint
CREATE TABLE "negociacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"titulo" text NOT NULL,
	"etapa" "etapa_negociacao" DEFAULT 'lead' NOT NULL,
	"etapa_desde" timestamp with time zone DEFAULT now() NOT NULL,
	"origem" "origem_lead" DEFAULT 'outro' NOT NULL,
	"data_desejada" date,
	"tipo_evento" text,
	"valor_centavos" bigint,
	"motivo_perda" text,
	"observacoes" text,
	"ultima_atividade_em" timestamp with time zone DEFAULT now() NOT NULL,
	"primeira_resposta_em" timestamp with time zone,
	"evento_id" uuid,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone,
	CONSTRAINT "negociacao_titulo" CHECK (length(trim("negociacao"."titulo")) > 0),
	CONSTRAINT "negociacao_valor" CHECK ("negociacao"."valor_centavos" is null or "negociacao"."valor_centavos" > 0),
	CONSTRAINT "negociacao_perdido_motivo" CHECK ("negociacao"."etapa" <> 'perdido' or length(trim(coalesce("negociacao"."motivo_perda", ''))) > 0)
);
--> statement-breakpoint
CREATE TABLE "negociacao_historico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"negociacao_id" uuid NOT NULL,
	"tipo" varchar(5) NOT NULL,
	"de" "etapa_negociacao",
	"para" "etapa_negociacao",
	"texto" text,
	"usuario_id" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "negociacao_historico_tipo" CHECK ("negociacao_historico"."tipo" in ('etapa', 'nota'))
);
--> statement-breakpoint
ALTER TABLE "hold" ADD CONSTRAINT "hold_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hold" ADD CONSTRAINT "hold_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hold" ADD CONSTRAINT "hold_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao_historico" ADD CONSTRAINT "negociacao_historico_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negociacao_historico" ADD CONSTRAINT "negociacao_historico_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "envio_publico_chave" ON "envio_publico" USING btree ("chave","criado_em");--> statement-breakpoint
CREATE INDEX "hold_negociacao" ON "hold" USING btree ("negociacao_id");--> statement-breakpoint
CREATE INDEX "hold_data" ON "hold" USING btree ("data");--> statement-breakpoint
CREATE INDEX "negociacao_cliente" ON "negociacao" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "negociacao_etapa" ON "negociacao" USING btree ("etapa");--> statement-breakpoint
CREATE INDEX "negociacao_historico_negociacao" ON "negociacao_historico" USING btree ("negociacao_id");--> statement-breakpoint

-- Regras do funil (Fase 5, bloco B) aplicadas no próprio banco.
-- Negociação e hold nunca são apagados (perdido e liberado ficam com motivo).
CREATE TRIGGER negociacao_sem_exclusao BEFORE DELETE ON negociacao FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER hold_sem_exclusao BEFORE DELETE ON hold FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
-- O histórico da negociação é só inserção: ninguém altera a data em que a etapa mudou.
CREATE FUNCTION historico_imutavel() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'O histórico da negociação não pode ser alterado nem apagado.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER negociacao_historico_imutavel BEFORE UPDATE OR DELETE ON negociacao_historico FOR EACH ROW EXECUTE FUNCTION historico_imutavel();
--> statement-breakpoint
CREATE TRIGGER auditar_negociacao AFTER INSERT OR UPDATE OR DELETE ON negociacao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_hold AFTER INSERT OR UPDATE OR DELETE ON hold FOR EACH ROW EXECUTE FUNCTION auditar();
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