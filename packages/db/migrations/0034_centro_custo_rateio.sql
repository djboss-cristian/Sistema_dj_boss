-- Centros de custo (Carro, Estúdio, "Turnê Sul jan/27") e rateio de um gasto entre shows ou centros.
-- Cada show já é um centro de custo; o centro_custo guarda os outros.
CREATE TABLE "centro_custo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"arquivado" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "centro_custo_nome" UNIQUE("nome"),
	CONSTRAINT "centro_custo_nome_preenchido" CHECK (length(trim("centro_custo"."nome")) > 0)
);
--> statement-breakpoint
ALTER TABLE "centro_custo" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER auditar_centro_custo AFTER INSERT OR UPDATE OR DELETE ON centro_custo FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- Centro de custo não se apaga: arquiva.
CREATE TRIGGER centro_custo_sem_exclusao BEFORE DELETE ON centro_custo FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "centro_custo_id" uuid;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_centro_custo_id_centro_custo_id_fk" FOREIGN KEY ("centro_custo_id") REFERENCES "public"."centro_custo"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- O lançamento vai direto para um show ou para um centro de custo, não para os dois.
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_show_ou_centro" CHECK ("lancamento"."evento_id" is null or "lancamento"."centro_custo_id" is null);
--> statement-breakpoint
CREATE INDEX "lancamento_centro_custo" ON "lancamento" USING btree ("centro_custo_id") WHERE "lancamento"."centro_custo_id" is not null;
--> statement-breakpoint
-- Parte de um gasto em cada destino (show ou centro de custo). As partes somam o valor do lançamento.
-- Fica escondida junto com o lançamento quando ele vai para a lixeira.
CREATE TABLE "lancamento_rateio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lancamento_id" uuid NOT NULL,
	"evento_id" uuid,
	"centro_custo_id" uuid,
	"valor_centavos" bigint NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rateio_um_destino" CHECK (("lancamento_rateio"."evento_id" is null) <> ("lancamento_rateio"."centro_custo_id" is null)),
	CONSTRAINT "rateio_valor_positivo" CHECK ("lancamento_rateio"."valor_centavos" > 0)
);
--> statement-breakpoint
ALTER TABLE "lancamento_rateio" ADD CONSTRAINT "lancamento_rateio_lancamento_id_lancamento_id_fk" FOREIGN KEY ("lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lancamento_rateio" ADD CONSTRAINT "lancamento_rateio_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lancamento_rateio" ADD CONSTRAINT "lancamento_rateio_centro_custo_id_centro_custo_id_fk" FOREIGN KEY ("centro_custo_id") REFERENCES "public"."centro_custo"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "lancamento_rateio_lancamento" ON "lancamento_rateio" USING btree ("lancamento_id");
--> statement-breakpoint
CREATE INDEX "lancamento_rateio_evento" ON "lancamento_rateio" USING btree ("evento_id") WHERE "lancamento_rateio"."evento_id" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_rateio_evento_unico" ON "lancamento_rateio" USING btree ("lancamento_id","evento_id") WHERE "lancamento_rateio"."evento_id" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_rateio_centro_unico" ON "lancamento_rateio" USING btree ("lancamento_id","centro_custo_id") WHERE "lancamento_rateio"."centro_custo_id" is not null;
--> statement-breakpoint
ALTER TABLE "lancamento_rateio" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER auditar_lancamento_rateio AFTER INSERT OR UPDATE OR DELETE ON lancamento_rateio FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
