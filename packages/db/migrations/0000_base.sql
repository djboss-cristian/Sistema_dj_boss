CREATE TYPE "public"."modulo" AS ENUM('financeiro', 'crm', 'eventos', 'producao', 'relatorios');--> statement-breakpoint
CREATE TYPE "public"."nivel" AS ENUM('nenhum', 'ver', 'editar');--> statement-breakpoint
CREATE TYPE "public"."papel" AS ENUM('dono', 'financeiro', 'vendedor', 'producao');--> statement-breakpoint
CREATE TYPE "public"."status_config" AS ENUM('a_preencher', 'preenchido');--> statement-breakpoint
CREATE TYPE "public"."tipo_caixa" AS ENUM('operacional_pj', 'pessoal_pf', 'reserva');--> statement-breakpoint
CREATE TABLE "auditoria" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"usuario_id" uuid,
	"ocorrido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"tabela" text NOT NULL,
	"registro_id" text,
	"acao" text NOT NULL,
	"antes" jsonb,
	"depois" jsonb
);
--> statement-breakpoint
CREATE TABLE "caixa" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"tipo" "tipo_caixa" NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cartao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"caixa_id" uuid NOT NULL,
	"apelido" text NOT NULL,
	"bandeira" text NOT NULL,
	"ultimos_digitos" varchar(4) NOT NULL,
	"dia_fechamento" integer NOT NULL,
	"dia_vencimento" integer NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cartao_ultimos_digitos" CHECK ("cartao"."ultimos_digitos" ~ '^[0-9]{4}$'),
	CONSTRAINT "cartao_dia_fechamento" CHECK ("cartao"."dia_fechamento" between 1 and 31),
	CONSTRAINT "cartao_dia_vencimento" CHECK ("cartao"."dia_vencimento" between 1 and 31)
);
--> statement-breakpoint
CREATE TABLE "cliente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"carteira_vendedor_id" uuid NOT NULL,
	"cadastrado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "configuracao" (
	"chave" text PRIMARY KEY NOT NULL,
	"valor" jsonb,
	"status" "status_config" DEFAULT 'a_preencher' NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"caixa_id" uuid NOT NULL,
	"banco" text NOT NULL,
	"apelido" text NOT NULL,
	"ultimos_digitos" varchar(4) NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "conta_ultimos_digitos" CHECK ("conta"."ultimos_digitos" ~ '^[0-9]{4}$')
);
--> statement-breakpoint
CREATE TABLE "delegacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"modulo" "modulo" NOT NULL,
	"nivel_anterior" "nivel" NOT NULL,
	"nivel_novo" "nivel" NOT NULL,
	"concedido_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dispositivo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"identificador" text NOT NULL,
	"descricao" text,
	"primeiro_acesso" timestamp with time zone DEFAULT now() NOT NULL,
	"ultimo_acesso" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dispositivo_usuario_id_identificador_unique" UNIQUE("usuario_id","identificador")
);
--> statement-breakpoint
CREATE TABLE "permissao_modulo" (
	"usuario_id" uuid NOT NULL,
	"modulo" "modulo" NOT NULL,
	"nivel" "nivel" NOT NULL,
	"concedido_por" uuid,
	"concedido_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "permissao_modulo_usuario_id_modulo_pk" PRIMARY KEY("usuario_id","modulo")
);
--> statement-breakpoint
CREATE TABLE "transferencia_carteira" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cliente_id" uuid NOT NULL,
	"de_vendedor_id" uuid NOT NULL,
	"para_vendedor_id" uuid NOT NULL,
	"transferido_por" uuid NOT NULL,
	"motivo" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"auth_id" uuid,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"papel" "papel" NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"desligado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuario_auth_id_unique" UNIQUE("auth_id"),
	CONSTRAINT "usuario_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "caixa" ADD CONSTRAINT "caixa_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cartao" ADD CONSTRAINT "cartao_caixa_id_caixa_id_fk" FOREIGN KEY ("caixa_id") REFERENCES "public"."caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cartao" ADD CONSTRAINT "cartao_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_carteira_vendedor_id_usuario_id_fk" FOREIGN KEY ("carteira_vendedor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_cadastrado_por_usuario_id_fk" FOREIGN KEY ("cadastrado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "configuracao" ADD CONSTRAINT "configuracao_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conta" ADD CONSTRAINT "conta_caixa_id_caixa_id_fk" FOREIGN KEY ("caixa_id") REFERENCES "public"."caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "conta" ADD CONSTRAINT "conta_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delegacao" ADD CONSTRAINT "delegacao_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "delegacao" ADD CONSTRAINT "delegacao_concedido_por_usuario_id_fk" FOREIGN KEY ("concedido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dispositivo" ADD CONSTRAINT "dispositivo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissao_modulo" ADD CONSTRAINT "permissao_modulo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "permissao_modulo" ADD CONSTRAINT "permissao_modulo_concedido_por_usuario_id_fk" FOREIGN KEY ("concedido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencia_carteira" ADD CONSTRAINT "transferencia_carteira_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencia_carteira" ADD CONSTRAINT "transferencia_carteira_de_vendedor_id_usuario_id_fk" FOREIGN KEY ("de_vendedor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencia_carteira" ADD CONSTRAINT "transferencia_carteira_para_vendedor_id_usuario_id_fk" FOREIGN KEY ("para_vendedor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferencia_carteira" ADD CONSTRAINT "transferencia_carteira_transferido_por_usuario_id_fk" FOREIGN KEY ("transferido_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;