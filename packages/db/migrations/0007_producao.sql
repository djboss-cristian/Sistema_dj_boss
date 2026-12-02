CREATE TYPE "public"."status_campo" AS ENUM('confirmado', 'pendente', 'nao_se_aplica');--> statement-breakpoint
CREATE TYPE "public"."status_ficha" AS ENUM('em_edicao', 'pronta');--> statement-breakpoint
CREATE TYPE "public"."tipo_secao" AS ENUM('contatos', 'apresentacao', 'transporte', 'hospedagem', 'tecnica', 'emergencia', 'observacoes');--> statement-breakpoint
CREATE TABLE "ficha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"status" "status_ficha" DEFAULT 'em_edicao' NOT NULL,
	"pronta_em" timestamp with time zone,
	"pronta_por" uuid,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"alterado_por" uuid NOT NULL,
	"alterado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ficha_evento_id_unique" UNIQUE("evento_id")
);
--> statement-breakpoint
CREATE TABLE "ficha_anexo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"secao_id" uuid NOT NULL,
	"caminho" text NOT NULL,
	"nome_arquivo" text NOT NULL,
	"tipo_mime" text NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"removido" boolean DEFAULT false NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ficha_anexo_caminho_unique" UNIQUE("caminho")
);
--> statement-breakpoint
CREATE TABLE "ficha_campo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"secao_id" uuid NOT NULL,
	"chave" text NOT NULL,
	"valor" text,
	"status" "status_campo" DEFAULT 'pendente' NOT NULL,
	CONSTRAINT "ficha_campo_unico" UNIQUE("secao_id","chave")
);
--> statement-breakpoint
CREATE TABLE "ficha_checklist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"secao_id" uuid NOT NULL,
	"texto" text NOT NULL,
	"feito" boolean DEFAULT false NOT NULL,
	"feito_por" uuid,
	"feito_em" timestamp with time zone,
	"removido" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ficha_contato" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"secao_id" uuid NOT NULL,
	"funcao" text NOT NULL,
	"nome" text NOT NULL,
	"telefone" varchar(13),
	"status" "status_campo" DEFAULT 'pendente' NOT NULL,
	"removido" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ficha_contato_telefone" CHECK ("ficha_contato"."telefone" is null or "ficha_contato"."telefone" ~ '^55[1-9][0-9]{9,10}$')
);
--> statement-breakpoint
CREATE TABLE "ficha_documento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ficha_id" uuid NOT NULL,
	"versao" integer NOT NULL,
	"caminho" text NOT NULL,
	"token" varchar(64) NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"revogado_em" timestamp with time zone,
	"revogado_por" uuid,
	"gerado_por" uuid NOT NULL,
	"gerado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ficha_documento_caminho_unique" UNIQUE("caminho"),
	CONSTRAINT "ficha_documento_token_unique" UNIQUE("token"),
	CONSTRAINT "ficha_documento_versao" UNIQUE("ficha_id","versao")
);
--> statement-breakpoint
CREATE TABLE "ficha_secao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ficha_id" uuid NOT NULL,
	"tipo" "tipo_secao" NOT NULL,
	"responsavel_id" uuid,
	"observacoes" text,
	CONSTRAINT "ficha_secao_unica" UNIQUE("ficha_id","tipo")
);
--> statement-breakpoint
ALTER TABLE "ficha" ADD CONSTRAINT "ficha_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha" ADD CONSTRAINT "ficha_pronta_por_usuario_id_fk" FOREIGN KEY ("pronta_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha" ADD CONSTRAINT "ficha_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha" ADD CONSTRAINT "ficha_alterado_por_usuario_id_fk" FOREIGN KEY ("alterado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_anexo" ADD CONSTRAINT "ficha_anexo_secao_id_ficha_secao_id_fk" FOREIGN KEY ("secao_id") REFERENCES "public"."ficha_secao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_anexo" ADD CONSTRAINT "ficha_anexo_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_campo" ADD CONSTRAINT "ficha_campo_secao_id_ficha_secao_id_fk" FOREIGN KEY ("secao_id") REFERENCES "public"."ficha_secao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_checklist" ADD CONSTRAINT "ficha_checklist_secao_id_ficha_secao_id_fk" FOREIGN KEY ("secao_id") REFERENCES "public"."ficha_secao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_checklist" ADD CONSTRAINT "ficha_checklist_feito_por_usuario_id_fk" FOREIGN KEY ("feito_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_contato" ADD CONSTRAINT "ficha_contato_secao_id_ficha_secao_id_fk" FOREIGN KEY ("secao_id") REFERENCES "public"."ficha_secao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_documento" ADD CONSTRAINT "ficha_documento_ficha_id_ficha_id_fk" FOREIGN KEY ("ficha_id") REFERENCES "public"."ficha"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_documento" ADD CONSTRAINT "ficha_documento_revogado_por_usuario_id_fk" FOREIGN KEY ("revogado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_documento" ADD CONSTRAINT "ficha_documento_gerado_por_usuario_id_fk" FOREIGN KEY ("gerado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_secao" ADD CONSTRAINT "ficha_secao_ficha_id_ficha_id_fk" FOREIGN KEY ("ficha_id") REFERENCES "public"."ficha"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ficha_secao" ADD CONSTRAINT "ficha_secao_responsavel_id_usuario_id_fk" FOREIGN KEY ("responsavel_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ficha_anexo_secao" ON "ficha_anexo" USING btree ("secao_id");--> statement-breakpoint
CREATE INDEX "ficha_checklist_secao" ON "ficha_checklist" USING btree ("secao_id");--> statement-breakpoint
CREATE INDEX "ficha_contato_secao" ON "ficha_contato" USING btree ("secao_id");