-- Data de início do controle: saldo de abertura por conta, parcelas já recebidas antes do controle
-- e lançamentos que ficam no histórico do show sem entrar no caixa.
CREATE TABLE "saldo_abertura" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"data" date NOT NULL,
	"valor_centavos" bigint NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saldo_abertura_conta_id_unique" UNIQUE("conta_id")
);
--> statement-breakpoint
ALTER TABLE "saldo_abertura" ADD CONSTRAINT "saldo_abertura_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saldo_abertura" ADD CONSTRAINT "saldo_abertura_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saldo_abertura" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER auditar_saldo_abertura AFTER INSERT OR UPDATE OR DELETE ON saldo_abertura FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
ALTER TABLE "evento_parcela" ADD COLUMN "recebida_antes_do_controle" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "antes_do_controle" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
