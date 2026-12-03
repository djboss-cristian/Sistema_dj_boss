CREATE TABLE "assistente_registro" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"pergunta" text NOT NULL,
	"modulo" text NOT NULL,
	"filtros_entendidos" text NOT NULL,
	"o_que_ficou_de_fora" text,
	"tokens_usados" integer DEFAULT 0 NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "limite_mensal_assistente" (
	"mes" text PRIMARY KEY NOT NULL,
	"consultas_realizadas" integer DEFAULT 0 NOT NULL,
	"limite_maximo" integer DEFAULT 300 NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assistente_registro" ADD CONSTRAINT "assistente_registro_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;