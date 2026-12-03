CREATE TYPE "public"."classe_transacao" AS ENUM('pendente', 'compra_cartao', 'pagamento_fatura', 'conciliada', 'ignorada');--> statement-breakpoint
CREATE TYPE "public"."escopo_financeiro" AS ENUM('pj', 'pf');--> statement-breakpoint
CREATE TYPE "public"."fonte_meta" AS ENUM('manual', 'saldo_escopo');--> statement-breakpoint
CREATE TYPE "public"."provedor_banco" AS ENUM('pluggy', 'sicredi_pj', 'inter_pj', 'ofx');--> statement-breakpoint
CREATE TABLE "aviso_enviado" (
	"chave" text PRIMARY KEY NOT NULL,
	"enviado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conexao_bancaria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"provedor" "provedor_banco" NOT NULL,
	"escopo" "escopo_financeiro" NOT NULL,
	"nome" text NOT NULL,
	"id_externo" text,
	"conta_id" uuid,
	"consentimento_expira_em" date,
	"ultima_sincronizacao" timestamp with time zone,
	"ultimo_erro" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inscricao_push" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inscricao_push_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "meta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"escopo" "escopo_financeiro" NOT NULL,
	"nome" text NOT NULL,
	"valor_alvo_centavos" bigint NOT NULL,
	"icone" text DEFAULT 'alvo' NOT NULL,
	"fonte" "fonte_meta" DEFAULT 'manual' NOT NULL,
	"valor_atual_centavos" bigint DEFAULT 0 NOT NULL,
	"concluida_em" timestamp with time zone,
	"comemorada_em" timestamp with time zone,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "meta_alvo" CHECK ("meta"."valor_alvo_centavos" > 0),
	CONSTRAINT "meta_atual" CHECK ("meta"."valor_atual_centavos" >= 0),
	CONSTRAINT "meta_nome" CHECK (length(trim("meta"."nome")) > 0)
);
--> statement-breakpoint
CREATE TABLE "preferencia" (
	"usuario_id" uuid NOT NULL,
	"chave" text NOT NULL,
	"valor" jsonb NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "preferencia_usuario_id_chave_pk" PRIMARY KEY("usuario_id","chave")
);
--> statement-breakpoint
CREATE TABLE "transacao_bancaria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conexao_id" uuid,
	"provedor" "provedor_banco" NOT NULL,
	"id_externo" text NOT NULL,
	"escopo" "escopo_financeiro" NOT NULL,
	"conta_id" uuid,
	"cartao_id" uuid,
	"final_cartao" varchar(4),
	"data" date NOT NULL,
	"descricao" text NOT NULL,
	"valor_centavos" bigint NOT NULL,
	"parcela_numero" integer,
	"parcela_total" integer,
	"classe" "classe_transacao" DEFAULT 'pendente' NOT NULL,
	"lancamento_id" uuid,
	"importado_por" uuid NOT NULL,
	"importado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transacao_bancaria_origem" UNIQUE("provedor","id_externo"),
	CONSTRAINT "transacao_valor" CHECK ("transacao_bancaria"."valor_centavos" <> 0)
);
--> statement-breakpoint
ALTER TABLE "categoria" DROP CONSTRAINT "categoria_nome_tipo_unique";--> statement-breakpoint
ALTER TABLE "categoria" ADD COLUMN "escopo" "escopo_financeiro" DEFAULT 'pj' NOT NULL;--> statement-breakpoint
ALTER TABLE "categoria" ADD COLUMN "ordem" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "conexao_bancaria" ADD CONSTRAINT "conexao_bancaria_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conexao_bancaria" ADD CONSTRAINT "conexao_bancaria_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inscricao_push" ADD CONSTRAINT "inscricao_push_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meta" ADD CONSTRAINT "meta_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preferencia" ADD CONSTRAINT "preferencia_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD CONSTRAINT "transacao_bancaria_conexao_id_conexao_bancaria_id_fk" FOREIGN KEY ("conexao_id") REFERENCES "public"."conexao_bancaria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD CONSTRAINT "transacao_bancaria_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD CONSTRAINT "transacao_bancaria_cartao_id_cartao_id_fk" FOREIGN KEY ("cartao_id") REFERENCES "public"."cartao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD CONSTRAINT "transacao_bancaria_lancamento_id_lancamento_id_fk" FOREIGN KEY ("lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD CONSTRAINT "transacao_bancaria_importado_por_usuario_id_fk" FOREIGN KEY ("importado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transacao_bancaria_data" ON "transacao_bancaria" USING btree ("data");--> statement-breakpoint
ALTER TABLE "categoria" ADD CONSTRAINT "categoria_nome_tipo_escopo" UNIQUE("nome","tipo","escopo");--> statement-breakpoint
-- Ordem inicial: alfabética dentro de cada tipo (nada muda de nome nem some).
UPDATE categoria c SET ordem = o.n FROM (
  SELECT id, row_number() OVER (PARTITION BY tipo, escopo ORDER BY nome) AS n FROM categoria
) o WHERE o.id = c.id;--> statement-breakpoint
CREATE TRIGGER meta_sem_exclusao BEFORE DELETE ON meta FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER conexao_bancaria_sem_exclusao BEFORE DELETE ON conexao_bancaria FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER transacao_bancaria_sem_exclusao BEFORE DELETE ON transacao_bancaria FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER auditar_meta AFTER INSERT OR UPDATE OR DELETE ON meta FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER auditar_conexao_bancaria AFTER INSERT OR UPDATE OR DELETE ON conexao_bancaria FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint
CREATE TRIGGER auditar_transacao_bancaria AFTER INSERT OR UPDATE OR DELETE ON transacao_bancaria FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint

-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;