CREATE TYPE "public"."origem_evento" AS ENUM('cache', 'comissao');--> statement-breakpoint
CREATE TYPE "public"."status_evento" AS ENUM('verde', 'amarelo', 'cinza');--> statement-breakpoint
CREATE TABLE "deslocamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"origem" text NOT NULL,
	"destino" text NOT NULL,
	"saida" timestamp NOT NULL,
	"chegada" timestamp NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deslocamento_tipo" CHECK ("deslocamento"."tipo" in ('carro', 'van', 'aviao', 'onibus', 'outro')),
	CONSTRAINT "deslocamento_horarios" CHECK ("deslocamento"."chegada" > "deslocamento"."saida")
);
--> statement-breakpoint
CREATE TABLE "evento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"data" date NOT NULL,
	"inicio" varchar(5),
	"fim" varchar(5),
	"cidade" text NOT NULL,
	"uf" varchar(2),
	"local" text,
	"cliente_id" uuid,
	"contratante" text,
	"cache_centavos" bigint,
	"comissao_bp" integer DEFAULT 2000 NOT NULL,
	"status" "status_evento" NOT NULL,
	"prazo_reserva" date,
	"vendedor_id" uuid,
	"origem" text DEFAULT 'manual' NOT NULL,
	"observacoes" text,
	"motivo_cancelamento" text,
	"cancelado_em" timestamp with time zone,
	"cancelado_por" uuid,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone,
	CONSTRAINT "evento_cache_positivo" CHECK ("evento"."cache_centavos" is null or "evento"."cache_centavos" > 0),
	CONSTRAINT "evento_verde_com_cache" CHECK ("evento"."status" <> 'verde' or "evento"."cache_centavos" is not null),
	CONSTRAINT "evento_amarelo_com_prazo" CHECK ("evento"."status" <> 'amarelo' or "evento"."prazo_reserva" is not null),
	CONSTRAINT "evento_cinza_com_motivo" CHECK ("evento"."status" <> 'cinza' or length(trim(coalesce("evento"."motivo_cancelamento", ''))) > 0),
	CONSTRAINT "evento_comissao" CHECK ("evento"."comissao_bp" between 0 and 10000),
	CONSTRAINT "evento_inicio" CHECK ("evento"."inicio" is null or "evento"."inicio" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "evento_fim" CHECK ("evento"."fim" is null or "evento"."fim" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
	CONSTRAINT "evento_origem" CHECK ("evento"."origem" in ('manual', 'crm', 'importacao'))
);
--> statement-breakpoint
CREATE TABLE "evento_equipe" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"evento_id" uuid NOT NULL,
	"usuario_id" uuid,
	"nome" text,
	"funcao" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evento_equipe_pessoa" CHECK (("evento_equipe"."usuario_id" is null) <> ("evento_equipe"."nome" is null))
);
--> statement-breakpoint
CREATE TABLE "repasse" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"quarta" date NOT NULL,
	"data_recebimento" date NOT NULL,
	"valor_recebido_centavos" bigint NOT NULL,
	"valor_esperado_centavos" bigint NOT NULL,
	"caixa_id" uuid NOT NULL,
	"conta_id" uuid,
	"observacoes" text,
	"cancelado" boolean DEFAULT false NOT NULL,
	"motivo_cancelamento" text,
	"cancelado_em" timestamp with time zone,
	"cancelado_por" uuid,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "repasse_valores" CHECK ("repasse"."valor_recebido_centavos" > 0 and "repasse"."valor_esperado_centavos" > 0),
	CONSTRAINT "repasse_quarta" CHECK (extract(isodow from "repasse"."quarta") = 3),
	CONSTRAINT "repasse_cancelado_com_motivo" CHECK (not "repasse"."cancelado" or length(trim(coalesce("repasse"."motivo_cancelamento", ''))) > 0)
);
--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "evento_id" uuid;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "origem_evento" "origem_evento";--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "repasse_id" uuid;--> statement-breakpoint
ALTER TABLE "deslocamento" ADD CONSTRAINT "deslocamento_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_vendedor_id_usuario_id_fk" FOREIGN KEY ("vendedor_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_cancelado_por_usuario_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento" ADD CONSTRAINT "evento_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD CONSTRAINT "evento_equipe_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD CONSTRAINT "evento_equipe_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repasse" ADD CONSTRAINT "repasse_caixa_id_caixa_id_fk" FOREIGN KEY ("caixa_id") REFERENCES "public"."caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repasse" ADD CONSTRAINT "repasse_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repasse" ADD CONSTRAINT "repasse_cancelado_por_usuario_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "repasse" ADD CONSTRAINT "repasse_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deslocamento_evento" ON "deslocamento" USING btree ("evento_id");--> statement-breakpoint
CREATE INDEX "evento_data" ON "evento" USING btree ("data");--> statement-breakpoint
CREATE UNIQUE INDEX "evento_equipe_usuario" ON "evento_equipe" USING btree ("evento_id","usuario_id") WHERE "evento_equipe"."usuario_id" is not null;--> statement-breakpoint
CREATE INDEX "evento_equipe_evento" ON "evento_equipe" USING btree ("evento_id");--> statement-breakpoint
CREATE INDEX "repasse_quarta_idx" ON "repasse" USING btree ("quarta");--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_evento_id_evento_id_fk" FOREIGN KEY ("evento_id") REFERENCES "public"."evento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_repasse_id_repasse_id_fk" FOREIGN KEY ("repasse_id") REFERENCES "public"."repasse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_evento_origem" ON "lancamento" USING btree ("evento_id","origem_evento") WHERE "lancamento"."origem_evento" is not null and "lancamento"."status" <> 'cancelado';--> statement-breakpoint
CREATE INDEX "lancamento_evento" ON "lancamento" USING btree ("evento_id");--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_origem_evento" CHECK ("lancamento"."origem_evento" is null or "lancamento"."evento_id" is not null);