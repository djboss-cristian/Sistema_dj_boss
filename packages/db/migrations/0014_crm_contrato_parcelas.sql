CREATE TABLE "contrato" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"negociacao_id" uuid,
	"cliente_id" uuid,
	"modelo_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"caminho" text NOT NULL,
	"nome_arquivo" text NOT NULL,
	"gerado_por" uuid NOT NULL,
	"gerado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contrato_caminho_unique" UNIQUE("caminho"),
	CONSTRAINT "contrato_evento_versao" UNIQUE("evento_id","versao")
);
--> statement-breakpoint
CREATE TABLE "evento_parcela" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"total" integer NOT NULL,
	"vencimento" date NOT NULL,
	"valor_centavos" bigint NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evento_parcela_valor" CHECK ("evento_parcela"."valor_centavos" > 0),
	CONSTRAINT "evento_parcela_ordem" CHECK ("evento_parcela"."numero" between 1 and "evento_parcela"."total" and "evento_parcela"."total" between 2 and 24)
);
--> statement-breakpoint
CREATE TABLE "modelo_contrato" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome_arquivo" text NOT NULL,
	"caminho" text NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"enviado_por" uuid NOT NULL,
	"enviado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modelo_contrato_caminho_unique" UNIQUE("caminho")
);
--> statement-breakpoint
CREATE TABLE "pos_venda" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"cliente_id" uuid,
	"nota" integer,
	"feedback" text NOT NULL,
	"proxima_data_sugerida" date,
	"registrado_por" uuid NOT NULL,
	"registrado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pos_venda_evento_id_unique" UNIQUE("evento_id"),
	CONSTRAINT "pos_venda_nota" CHECK ("pos_venda"."nota" is null or "pos_venda"."nota" between 1 and 5),
	CONSTRAINT "pos_venda_feedback" CHECK (length(trim("pos_venda"."feedback")) > 0)
);
--> statement-breakpoint
DROP INDEX "lancamento_evento_origem";--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "parceria" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "contrato" ADD CONSTRAINT "contrato_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato" ADD CONSTRAINT "contrato_negociacao_id_negociacao_id_fk" FOREIGN KEY ("negociacao_id") REFERENCES "public"."negociacao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato" ADD CONSTRAINT "contrato_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato" ADD CONSTRAINT "contrato_modelo_id_modelo_contrato_id_fk" FOREIGN KEY ("modelo_id") REFERENCES "public"."modelo_contrato"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contrato" ADD CONSTRAINT "contrato_gerado_por_usuario_id_fk" FOREIGN KEY ("gerado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_parcela" ADD CONSTRAINT "evento_parcela_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_parcela" ADD CONSTRAINT "evento_parcela_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modelo_contrato" ADD CONSTRAINT "modelo_contrato_enviado_por_usuario_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_venda" ADD CONSTRAINT "pos_venda_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_venda" ADD CONSTRAINT "pos_venda_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pos_venda" ADD CONSTRAINT "pos_venda_registrado_por_usuario_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contrato_cliente" ON "contrato" USING btree ("cliente_id");--> statement-breakpoint
CREATE UNIQUE INDEX "evento_parcela_numero" ON "evento_parcela" USING btree ("evento_id","numero") WHERE "evento_parcela"."ativo";--> statement-breakpoint
CREATE UNIQUE INDEX "modelo_contrato_um_ativo" ON "modelo_contrato" USING btree ("ativo") WHERE "modelo_contrato"."ativo";--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_evento_origem_parcela" ON "lancamento" USING btree ("evento_id","origem_evento",coalesce("parcela_numero", 0)) WHERE "lancamento"."origem_evento" is not null and "lancamento"."status" <> 'cancelado';--> statement-breakpoint
CREATE TRIGGER modelo_contrato_sem_exclusao BEFORE DELETE ON modelo_contrato FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER contrato_sem_exclusao BEFORE DELETE ON contrato FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER evento_parcela_sem_exclusao BEFORE DELETE ON evento_parcela FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER pos_venda_sem_exclusao BEFORE DELETE ON pos_venda FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER auditar_modelo_contrato AFTER INSERT OR UPDATE OR DELETE ON modelo_contrato FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER auditar_contrato AFTER INSERT OR UPDATE OR DELETE ON contrato FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER auditar_evento_parcela AFTER INSERT OR UPDATE OR DELETE ON evento_parcela FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER auditar_pos_venda AFTER INSERT OR UPDATE OR DELETE ON pos_venda FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint

-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;