CREATE TABLE "grupo_pessoa" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	"arquivado" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "funcao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"valor_padrao_centavos" bigint,
	"arquivado" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "funcao_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "pessoa" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome_completo" text NOT NULL,
	"nome_artistico" text,
	"funcao_id" uuid,
	"grupo_id" uuid,
	"cpf" varchar(11),
	"rg" text,
	"nascimento" date,
	"email" text,
	"whatsapp" varchar(13),
	"endereco" text,
	"emergencia_nome" text,
	"emergencia_telefone" text,
	"pix" text,
	"observacoes" text,
	"foto_caminho" text,
	"usuario_id" uuid,
	"apagado_em" timestamp with time zone,
	"apagado_por" uuid,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pessoa_usuario_id_unique" UNIQUE("usuario_id"),
	CONSTRAINT "pessoa_cpf" CHECK ("pessoa"."cpf" is null or "pessoa"."cpf" ~ '^[0-9]{11}$'),
	CONSTRAINT "pessoa_whatsapp" CHECK ("pessoa"."whatsapp" is null or "pessoa"."whatsapp" ~ '^55[1-9][0-9]{9,10}$')
);
--> statement-breakpoint
ALTER TABLE "pessoa" ADD CONSTRAINT "pessoa_funcao_id_funcao_id_fk" FOREIGN KEY ("funcao_id") REFERENCES "public"."funcao"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pessoa" ADD CONSTRAINT "pessoa_grupo_id_grupo_pessoa_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupo_pessoa"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pessoa" ADD CONSTRAINT "pessoa_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pessoa" ADD CONSTRAINT "pessoa_apagado_por_usuario_id_fk" FOREIGN KEY ("apagado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pessoa" ADD CONSTRAINT "pessoa_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "pessoa_grupo" ON "pessoa" USING btree ("grupo_id");
--> statement-breakpoint
CREATE INDEX "pessoa_funcao" ON "pessoa" USING btree ("funcao_id");
--> statement-breakpoint
CREATE TRIGGER auditar_grupo_pessoa AFTER INSERT OR UPDATE OR DELETE ON grupo_pessoa FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_funcao AFTER INSERT OR UPDATE OR DELETE ON funcao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_pessoa AFTER INSERT OR UPDATE OR DELETE ON pessoa FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- Cada usuário existente ganha uma pessoa (idempotente).
INSERT INTO pessoa (nome_completo, email, usuario_id)
SELECT u.nome, u.email, u.id FROM usuario u
WHERE NOT EXISTS (SELECT 1 FROM pessoa p WHERE p.usuario_id = u.id);
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
