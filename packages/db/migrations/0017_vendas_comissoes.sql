CREATE TYPE "public"."forma_comissao" AS ENUM('percentual', 'fixo');--> statement-breakpoint
CREATE TYPE "public"."periodo_meta" AS ENUM('mensal', 'anual');--> statement-breakpoint
CREATE TYPE "public"."tipo_meta_vendedor" AS ENUM('valor_vendido', 'comissao', 'shows');--> statement-breakpoint
CREATE TABLE "comissao_venda" (
	"evento_id" uuid PRIMARY KEY NOT NULL,
	"forma" "forma_comissao" NOT NULL,
	"valor" bigint NOT NULL,
	"definido_por" uuid NOT NULL,
	"definido_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comissao_venda_valor" CHECK ("comissao_venda"."valor" >= 0 and ("comissao_venda"."forma" = 'fixo' or "comissao_venda"."valor" <= 10000))
);
--> statement-breakpoint
CREATE TABLE "comissao_vendedor" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"forma" "forma_comissao" DEFAULT 'percentual' NOT NULL,
	"valor" bigint DEFAULT 0 NOT NULL,
	"ver_pagamentos" boolean DEFAULT false NOT NULL,
	"atualizado_por" uuid NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "comissao_vendedor_valor" CHECK ("comissao_vendedor"."valor" >= 0 and ("comissao_vendedor"."forma" = 'fixo' or "comissao_vendedor"."valor" <= 10000))
);
--> statement-breakpoint
CREATE TABLE "meta_vendedor" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"vendedor_id" uuid NOT NULL,
	"tipo" "tipo_meta_vendedor" NOT NULL,
	"alvo" bigint NOT NULL,
	"periodo" "periodo_meta" NOT NULL,
	"referencia" date NOT NULL,
	"concluida_em" timestamp with time zone,
	"comemorada_em" timestamp with time zone,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meta_vendedor_alvo" CHECK ("meta_vendedor"."alvo" > 0),
	CONSTRAINT "meta_vendedor_referencia" CHECK (extract(day from "meta_vendedor"."referencia") = 1 and ("meta_vendedor"."periodo" = 'mensal' or extract(month from "meta_vendedor"."referencia") = 1))
);
--> statement-breakpoint
ALTER TABLE "comissao_venda" ADD CONSTRAINT "comissao_venda_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissao_venda" ADD CONSTRAINT "comissao_venda_definido_por_usuario_id_fk" FOREIGN KEY ("definido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissao_vendedor" ADD CONSTRAINT "comissao_vendedor_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "comissao_vendedor" ADD CONSTRAINT "comissao_vendedor_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_vendedor" ADD CONSTRAINT "meta_vendedor_vendedor_id_usuario_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta_vendedor" ADD CONSTRAINT "meta_vendedor_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meta_vendedor_vendedor" ON "meta_vendedor" USING btree ("vendedor_id");--> statement-breakpoint
CREATE TRIGGER auditar_comissao_vendedor AFTER INSERT OR UPDATE OR DELETE ON comissao_vendedor FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER auditar_comissao_venda AFTER INSERT OR UPDATE OR DELETE ON comissao_venda FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER auditar_meta_vendedor AFTER INSERT OR UPDATE OR DELETE ON meta_vendedor FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint

-- Vendedor nunca acessa o Financeiro. Se algum vendedor tinha a permissão, ela vira "nenhum"
-- (fica registrado na auditoria). Depois, o banco recusa liberar.
UPDATE permissao_modulo SET nivel = 'nenhum'
 WHERE modulo = 'financeiro' AND nivel <> 'nenhum'
   AND usuario_id IN (SELECT id FROM usuario WHERE papel = 'vendedor');--> statement-breakpoint
CREATE FUNCTION vendedor_sem_financeiro() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.modulo = 'financeiro' AND NEW.nivel <> 'nenhum'
     AND EXISTS (SELECT 1 FROM usuario WHERE id = NEW.usuario_id AND papel = 'vendedor') THEN
    RAISE EXCEPTION 'Vendedor não pode ter acesso ao Financeiro.';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER permissao_vendedor_sem_financeiro BEFORE INSERT OR UPDATE ON permissao_modulo FOR EACH ROW EXECUTE FUNCTION vendedor_sem_financeiro();--> statement-breakpoint
CREATE FUNCTION papel_vendedor_sem_financeiro() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.papel = 'vendedor' AND EXISTS (
       SELECT 1 FROM permissao_modulo WHERE usuario_id = NEW.id AND modulo = 'financeiro' AND nivel <> 'nenhum') THEN
    RAISE EXCEPTION 'Tire o acesso ao Financeiro antes de tornar a pessoa vendedora.';
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER usuario_vendedor_sem_financeiro BEFORE UPDATE OF papel ON usuario FOR EACH ROW EXECUTE FUNCTION papel_vendedor_sem_financeiro();--> statement-breakpoint

-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;