-- Lixeira: apagar vira marca (apagado_em, apagado_por) em lotes (lote_lixeira); restaurar devolve o lote.
-- A exclusão física só existe no expurgo, dentro de uma transação com `set local app.expurgo = 'on'`.
ALTER TABLE "lancamento" ADD COLUMN "apagado_em" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "apagado_por" uuid;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "lote_lixeira" uuid;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_apagado_por_usuario_id_fk" FOREIGN KEY ("apagado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "lancamento_lote_lixeira" ON "lancamento" USING btree ("lote_lixeira") WHERE "lancamento"."lote_lixeira" is not null;
--> statement-breakpoint
ALTER TABLE "evento" ADD COLUMN "apagado_em" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "evento" ADD COLUMN "apagado_por" uuid;
--> statement-breakpoint
ALTER TABLE "evento" ADD COLUMN "lote_lixeira" uuid;
--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_apagado_por_usuario_id_fk" FOREIGN KEY ("apagado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "evento_lote_lixeira" ON "evento" USING btree ("lote_lixeira") WHERE "evento"."lote_lixeira" is not null;
--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "apagado_em" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "apagado_por" uuid;
--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "lote_lixeira" uuid;
--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_apagado_por_usuario_id_fk" FOREIGN KEY ("apagado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "cliente_lote_lixeira" ON "cliente" USING btree ("lote_lixeira") WHERE "cliente"."lote_lixeira" is not null;
--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "apagado_em" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "apagado_por" uuid;
--> statement-breakpoint
ALTER TABLE "negociacao" ADD COLUMN "lote_lixeira" uuid;
--> statement-breakpoint
ALTER TABLE "negociacao" ADD CONSTRAINT "negociacao_apagado_por_usuario_id_fk" FOREIGN KEY ("apagado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "negociacao_lote_lixeira" ON "negociacao" USING btree ("lote_lixeira") WHERE "negociacao"."lote_lixeira" is not null;
--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD COLUMN "apagado_em" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD COLUMN "apagado_por" uuid;
--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD COLUMN "lote_lixeira" uuid;
--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_apagado_por_usuario_id_fk" FOREIGN KEY ("apagado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "despesa_modelo_lote_lixeira" ON "despesa_modelo" USING btree ("lote_lixeira") WHERE "despesa_modelo"."lote_lixeira" is not null;
--> statement-breakpoint
-- A pessoa já tem apagado_em e apagado_por (cadastro de pessoas); só ganha o lote.
ALTER TABLE "pessoa" ADD COLUMN "lote_lixeira" uuid;
--> statement-breakpoint
CREATE INDEX "pessoa_lote_lixeira" ON "pessoa" USING btree ("lote_lixeira") WHERE "pessoa"."lote_lixeira" is not null;
--> statement-breakpoint
-- Um pagamento de fatura e um ajuste de cada tipo por parcela: o que está na lixeira não conta.
DROP INDEX "lancamento_um_pagamento_por_fatura";
--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_um_pagamento_por_fatura" ON "lancamento" USING btree ("fatura_paga_id") WHERE "lancamento"."fatura_paga_id" is not null and "lancamento"."status" <> 'cancelado' and "lancamento"."apagado_em" is null;
--> statement-breakpoint
DROP INDEX "lancamento_ajuste_tipo";
--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_ajuste_tipo" ON "lancamento" USING btree ("ajuste_de_id","tipo_ajuste") WHERE "lancamento"."ajuste_de_id" is not null and "lancamento"."status" <> 'cancelado' and "lancamento"."apagado_em" is null;
--> statement-breakpoint
-- Nada é excluído fisicamente, exceto no expurgo da lixeira (só o administrador, numa transação).
CREATE OR REPLACE FUNCTION bloquear_exclusao() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.expurgo', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Registro de % não pode ser excluído. Desative ou cancele com motivo.', TG_TABLE_NAME;
END;
$$;
--> statement-breakpoint
-- O histórico da negociação segue só inserção; sai junto com a negociação no expurgo.
CREATE OR REPLACE FUNCTION historico_imutavel() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.expurgo', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'O histórico da negociação não pode ser alterado nem apagado.';
END;
$$;
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
