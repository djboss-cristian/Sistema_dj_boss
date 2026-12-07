-- Bloco B (Automação): cupom por foto, junção com desfazer e adiantamento. Aditiva: nada é apagado nem renomeado.
CREATE TYPE "public"."situacao_cupom" AS ENUM('para_confirmar', 'confirmado', 'descartado');
--> statement-breakpoint
CREATE TABLE "cupom" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"caminho" text NOT NULL,
	"hash_original" text,
	"chave_offline" text,
	"situacao" "situacao_cupom" DEFAULT 'para_confirmar' NOT NULL,
	"leitura" jsonb,
	"lido_em" timestamp with time zone,
	"modelo" text,
	"tokens_usados" integer DEFAULT 0 NOT NULL,
	"erro_leitura" text,
	"nao_juntar" boolean DEFAULT false NOT NULL,
	"enviado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmado_por" uuid,
	"confirmado_em" timestamp with time zone,
	CONSTRAINT "cupom_caminho_unique" UNIQUE("caminho"),
	CONSTRAINT "cupom_hash_original_unique" UNIQUE("hash_original"),
	CONSTRAINT "cupom_chave_offline_unique" UNIQUE("chave_offline")
);
--> statement-breakpoint
CREATE TABLE "adiantamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pessoa_id" uuid NOT NULL,
	"caixa_id" uuid NOT NULL,
	"conta_id" uuid NOT NULL,
	"valor_centavos" bigint NOT NULL,
	"data" date NOT NULL,
	"descricao" text NOT NULL,
	"evento_id" uuid,
	"centro_custo_id" uuid,
	"acerto_tipo" text,
	"acerto_valor_centavos" bigint,
	"acerto_data" date,
	"acerto_conta_id" uuid,
	"acertado_em" timestamp with time zone,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"apagado_em" timestamp with time zone,
	"apagado_por" uuid,
	"lote_lixeira" uuid,
	CONSTRAINT "adiantamento_valor" CHECK ("adiantamento"."valor_centavos" > 0),
	CONSTRAINT "adiantamento_show_ou_centro" CHECK ("adiantamento"."evento_id" is null or "adiantamento"."centro_custo_id" is null),
	CONSTRAINT "adiantamento_acerto_tipo" CHECK ("adiantamento"."acerto_tipo" is null or "adiantamento"."acerto_tipo" in ('devolucao', 'complemento')),
	CONSTRAINT "adiantamento_acerto_valor" CHECK ("adiantamento"."acerto_valor_centavos" is null or "adiantamento"."acerto_valor_centavos" >= 0)
);
--> statement-breakpoint
CREATE TABLE "juncao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" text NOT NULL,
	"transacao_id" uuid,
	"cupom_id" uuid,
	"lancamento_ids" uuid[] NOT NULL,
	"criados_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"estado_anterior" jsonb NOT NULL,
	"automatica" boolean NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"criado_por" uuid,
	"desfeita_em" timestamp with time zone,
	"desfeita_por" uuid,
	CONSTRAINT "juncao_tipo" CHECK ("juncao"."tipo" in ('transacao', 'pix_cache', 'cupom'))
);
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "cupom_id" uuid;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "pago_por_pessoa_id" uuid;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "adiantamento_id" uuid;
--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD COLUMN "adiantamento_id" uuid;
--> statement-breakpoint
ALTER TABLE "cupom" ADD CONSTRAINT "cupom_enviado_por_usuario_id_fk" FOREIGN KEY ("enviado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "cupom" ADD CONSTRAINT "cupom_confirmado_por_usuario_id_fk" FOREIGN KEY ("confirmado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_pessoa_id_pessoa_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoa"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_caixa_id_caixa_id_fk" FOREIGN KEY ("caixa_id") REFERENCES "public"."caixa"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_centro_custo_id_centro_custo_id_fk" FOREIGN KEY ("centro_custo_id") REFERENCES "public"."centro_custo"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_acerto_conta_id_conta_id_fk" FOREIGN KEY ("acerto_conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "adiantamento" ADD CONSTRAINT "adiantamento_apagado_por_usuario_id_fk" FOREIGN KEY ("apagado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "juncao" ADD CONSTRAINT "juncao_transacao_id_transacao_bancaria_id_fk" FOREIGN KEY ("transacao_id") REFERENCES "public"."transacao_bancaria"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "juncao" ADD CONSTRAINT "juncao_cupom_id_cupom_id_fk" FOREIGN KEY ("cupom_id") REFERENCES "public"."cupom"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "juncao" ADD CONSTRAINT "juncao_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "juncao" ADD CONSTRAINT "juncao_desfeita_por_usuario_id_fk" FOREIGN KEY ("desfeita_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_cupom_id_cupom_id_fk" FOREIGN KEY ("cupom_id") REFERENCES "public"."cupom"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_pago_por_pessoa_id_pessoa_id_fk" FOREIGN KEY ("pago_por_pessoa_id") REFERENCES "public"."pessoa"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_adiantamento_id_adiantamento_id_fk" FOREIGN KEY ("adiantamento_id") REFERENCES "public"."adiantamento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD CONSTRAINT "transacao_bancaria_adiantamento_id_adiantamento_id_fk" FOREIGN KEY ("adiantamento_id") REFERENCES "public"."adiantamento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_pago_por" CHECK ("lancamento"."pago_por_pessoa_id" is null or ("lancamento"."tipo" = 'despesa' and "lancamento"."cartao_id" is null));
--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_adiantamento" CHECK ("lancamento"."adiantamento_id" is null or ("lancamento"."tipo" = 'despesa' and "lancamento"."forma_pagamento" = 'dinheiro' and "lancamento"."conta_id" is null));
--> statement-breakpoint
CREATE INDEX "adiantamento_lote_lixeira" ON "adiantamento" USING btree ("lote_lixeira") WHERE "adiantamento"."lote_lixeira" is not null;
--> statement-breakpoint
CREATE INDEX "lancamento_cupom" ON "lancamento" USING btree ("cupom_id") WHERE "lancamento"."cupom_id" is not null;
--> statement-breakpoint
CREATE INDEX "lancamento_adiantamento_idx" ON "lancamento" USING btree ("adiantamento_id") WHERE "lancamento"."adiantamento_id" is not null;
--> statement-breakpoint
CREATE INDEX "juncao_transacao" ON "juncao" USING btree ("transacao_id") WHERE "juncao"."transacao_id" is not null;
--> statement-breakpoint
CREATE INDEX "juncao_cupom" ON "juncao" USING btree ("cupom_id") WHERE "juncao"."cupom_id" is not null;
--> statement-breakpoint
CREATE TRIGGER auditar_cupom AFTER INSERT OR UPDATE OR DELETE ON cupom FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_juncao AFTER INSERT OR UPDATE OR DELETE ON juncao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_adiantamento AFTER INSERT OR UPDATE OR DELETE ON adiantamento FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
