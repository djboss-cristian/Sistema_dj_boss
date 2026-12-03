CREATE TABLE "cliente_contato" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"responsavel" text,
	"cargo" text,
	"whatsapp" varchar(13),
	"email" text,
	"instagram" text,
	"outros" text,
	"removido" boolean DEFAULT false NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cliente_contato_whatsapp_digitos" CHECK ("cliente_contato"."whatsapp" is null or "cliente_contato"."whatsapp" ~ '^55[0-9]{10,11}$')
);
--> statement-breakpoint
CREATE TABLE "cliente_etiqueta" (
	"cliente_id" uuid NOT NULL,
	"etiqueta_id" uuid NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cliente_etiqueta_cliente_id_etiqueta_id_pk" PRIMARY KEY("cliente_id","etiqueta_id")
);
--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "razao_social" text;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "fantasia" text;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "tipo_pessoa" varchar(2);--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "cnpj" varchar(14);--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "situacao_cadastral" text;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "atividade_principal" text;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "data_abertura" date;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "consulta_cnpj_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "endereco" text;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "cidade" text;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "uf" varchar(2);--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "capacidade" integer;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "dias_funcionamento" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "observacoes" text;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "cadastro_incompleto" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "atualizado_por" uuid;--> statement-breakpoint
ALTER TABLE "cliente" ADD COLUMN "atualizado_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "etiqueta" ADD COLUMN "grupo" text;--> statement-breakpoint
ALTER TABLE "etiqueta" ADD COLUMN "cor" varchar(7) DEFAULT '#6b5e52' NOT NULL;--> statement-breakpoint
ALTER TABLE "etiqueta" ADD COLUMN "arquivada" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "cliente_contato" ADD CONSTRAINT "cliente_contato_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente_contato" ADD CONSTRAINT "cliente_contato_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente_etiqueta" ADD CONSTRAINT "cliente_etiqueta_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente_etiqueta" ADD CONSTRAINT "cliente_etiqueta_etiqueta_id_etiqueta_id_fk" FOREIGN KEY ("etiqueta_id") REFERENCES "public"."etiqueta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente_etiqueta" ADD CONSTRAINT "cliente_etiqueta_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cliente_contato_cliente" ON "cliente_contato" USING btree ("cliente_id");--> statement-breakpoint
CREATE INDEX "cliente_contato_whatsapp" ON "cliente_contato" USING btree ("whatsapp");--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cliente_cnpj" ON "cliente" USING btree ("cnpj") WHERE "cliente"."cnpj" is not null;--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_cnpj_digitos" CHECK ("cliente"."cnpj" is null or "cliente"."cnpj" ~ '^[0-9]{14}$');--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_tipo_pessoa" CHECK ("cliente"."tipo_pessoa" is null or "cliente"."tipo_pessoa" in ('pf', 'pj'));--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_capacidade" CHECK ("cliente"."capacidade" is null or "cliente"."capacidade" > 0);--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_nome" CHECK (length(trim("cliente"."nome")) > 0);--> statement-breakpoint
ALTER TABLE "etiqueta" ADD CONSTRAINT "etiqueta_cor" CHECK ("etiqueta"."cor" ~ '^#[0-9a-fA-F]{6}$');--> statement-breakpoint

-- Regras do CRM (Fase 5, bloco A) aplicadas no próprio banco.
-- Cliente e contato nunca são apagados (contato removido fica marcado).
CREATE TRIGGER cliente_sem_exclusao BEFORE DELETE ON cliente FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER cliente_contato_sem_exclusao BEFORE DELETE ON cliente_contato FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER auditar_cliente_contato AFTER INSERT OR UPDATE OR DELETE ON cliente_contato FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_cliente_etiqueta AFTER INSERT OR UPDATE OR DELETE ON cliente_etiqueta FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint

-- Etiquetas da especificação (crm.md). Editáveis; o usuário cria outras.
INSERT INTO etiqueta (nome, grupo, cor) VALUES
  ('Formatura', 'tipo_evento', '#7a4a1e'),
  ('Expo', 'tipo_evento', '#7a4a1e'),
  ('Rodeio', 'tipo_evento', '#7a4a1e'),
  ('Casa noturna', 'tipo_evento', '#7a4a1e'),
  ('Festa privada', 'tipo_evento', '#7a4a1e'),
  ('Prefeitura', 'tipo_evento', '#7a4a1e'),
  ('Corporativo', 'tipo_evento', '#7a4a1e'),
  ('Clube', 'tipo_evento', '#7a4a1e'),
  ('Cachê fixo', 'pagamento', '#2f6b3a'),
  ('Percentual', 'pagamento', '#2f6b3a'),
  ('Instagram', 'origem', '#5b4a8a'),
  ('WhatsApp', 'origem', '#5b4a8a'),
  ('Indicação', 'origem', '#5b4a8a'),
  ('Prospecção', 'origem', '#5b4a8a'),
  ('Quente', 'temperatura', '#b3402a'),
  ('Morno', 'temperatura', '#b8860b'),
  ('Frio', 'temperatura', '#2b6a8f'),
  ('Lead', 'estagio', '#6b5e52'),
  ('Win', 'estagio', '#2f6b3a'),
  ('Perdido', 'estagio', '#8a3a2a')
ON CONFLICT (nome) DO NOTHING;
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