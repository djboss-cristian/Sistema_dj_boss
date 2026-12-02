CREATE TYPE "public"."forma_pagamento" AS ENUM('pix', 'boleto', 'transferencia_bancaria', 'dinheiro', 'cartao_debito', 'cartao_credito', 'debito_automatico');--> statement-breakpoint
CREATE TYPE "public"."status_lancamento" AS ENUM('previsto', 'pago', 'cancelado');--> statement-breakpoint
CREATE TYPE "public"."tipo_categoria" AS ENUM('receita', 'despesa');--> statement-breakpoint
CREATE TYPE "public"."tipo_despesa" AS ENUM('fixa_mensal', 'fixa_prazo', 'parcelada', 'balao_anual', 'por_evento', 'eventual');--> statement-breakpoint
CREATE TYPE "public"."tipo_lancamento" AS ENUM('receita', 'despesa', 'transferencia', 'pagamento_fatura');--> statement-breakpoint
CREATE TABLE "anexo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lancamento_id" uuid NOT NULL,
	"caminho" text NOT NULL,
	"nome_arquivo" text NOT NULL,
	"tipo_mime" text NOT NULL,
	"tamanho_bytes" integer NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "anexo_caminho_unique" UNIQUE("caminho")
);
--> statement-breakpoint
CREATE TABLE "categoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"tipo" "tipo_categoria" NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categoria_nome_tipo_unique" UNIQUE("nome","tipo")
);
--> statement-breakpoint
CREATE TABLE "despesa_modelo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" "tipo_despesa" NOT NULL,
	"descricao" text NOT NULL,
	"categoria_id" uuid NOT NULL,
	"subcategoria_id" uuid,
	"caixa_id" uuid NOT NULL,
	"conta_id" uuid,
	"cartao_id" uuid,
	"forma_pagamento" "forma_pagamento" NOT NULL,
	"valor_centavos" bigint,
	"dia_vencimento" integer NOT NULL,
	"mes_vencimento" integer,
	"inicio" date NOT NULL,
	"termino" date,
	"numero_parcelas" integer,
	"chave_configuracao" text,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "despesa_modelo_chave_configuracao_unique" UNIQUE("chave_configuracao"),
	CONSTRAINT "despesa_modelo_valor" CHECK ("despesa_modelo"."valor_centavos" is null or "despesa_modelo"."valor_centavos" > 0),
	CONSTRAINT "despesa_modelo_dia" CHECK ("despesa_modelo"."dia_vencimento" between 1 and 31),
	CONSTRAINT "despesa_modelo_mes" CHECK ("despesa_modelo"."mes_vencimento" is null or "despesa_modelo"."mes_vencimento" between 1 and 12),
	CONSTRAINT "despesa_modelo_parcelas" CHECK ("despesa_modelo"."numero_parcelas" is null or "despesa_modelo"."numero_parcelas" between 1 and 120),
	CONSTRAINT "despesa_modelo_conta_ou_cartao" CHECK ("despesa_modelo"."conta_id" is null or "despesa_modelo"."cartao_id" is null)
);
--> statement-breakpoint
CREATE TABLE "etiqueta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "etiqueta_nome_unique" UNIQUE("nome")
);
--> statement-breakpoint
CREATE TABLE "fatura" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cartao_id" uuid NOT NULL,
	"mes_referencia" date NOT NULL,
	"fechamento" date NOT NULL,
	"vencimento" date NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fatura_cartao_id_mes_referencia_unique" UNIQUE("cartao_id","mes_referencia")
);
--> statement-breakpoint
CREATE TABLE "lancamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" "tipo_lancamento" NOT NULL,
	"status" "status_lancamento" DEFAULT 'previsto' NOT NULL,
	"tipo_despesa" "tipo_despesa",
	"categoria_id" uuid,
	"subcategoria_id" uuid,
	"descricao" text NOT NULL,
	"valor_centavos" bigint,
	"competencia" date NOT NULL,
	"vencimento" date NOT NULL,
	"data_pagamento" date,
	"caixa_id" uuid NOT NULL,
	"conta_id" uuid,
	"caixa_destino_id" uuid,
	"conta_destino_id" uuid,
	"cartao_id" uuid,
	"data_compra" date,
	"fatura_id" uuid,
	"fatura_paga_id" uuid,
	"forma_pagamento" "forma_pagamento" NOT NULL,
	"cliente_id" uuid,
	"despesa_modelo_id" uuid,
	"parcela_numero" integer,
	"parcela_total" integer,
	"chave_offline" text,
	"observacoes" text,
	"motivo_cancelamento" text,
	"cancelado_em" timestamp with time zone,
	"cancelado_por" uuid,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone,
	CONSTRAINT "lancamento_chave_offline_unique" UNIQUE("chave_offline"),
	CONSTRAINT "lancamento_valor_positivo" CHECK ("lancamento"."valor_centavos" is null or "lancamento"."valor_centavos" > 0),
	CONSTRAINT "lancamento_pendente_so_despesa" CHECK ("lancamento"."valor_centavos" is not null or ("lancamento"."tipo" = 'despesa' and "lancamento"."cartao_id" is null)),
	CONSTRAINT "lancamento_pago_completo" CHECK ("lancamento"."status" <> 'pago' or ("lancamento"."valor_centavos" is not null and "lancamento"."data_pagamento" is not null)),
	CONSTRAINT "lancamento_cancelado_com_motivo" CHECK ("lancamento"."status" <> 'cancelado' or length(trim(coalesce("lancamento"."motivo_cancelamento", ''))) > 0),
	CONSTRAINT "lancamento_transferencia" CHECK (("lancamento"."tipo" = 'transferencia') = ("lancamento"."caixa_destino_id" is not null) and ("lancamento"."caixa_destino_id" is null or "lancamento"."caixa_destino_id" <> "lancamento"."caixa_id")),
	CONSTRAINT "lancamento_pagamento_fatura" CHECK (("lancamento"."tipo" = 'pagamento_fatura') = ("lancamento"."fatura_paga_id" is not null)),
	CONSTRAINT "lancamento_compra_cartao" CHECK (("lancamento"."cartao_id" is null) = ("lancamento"."fatura_id" is null) and ("lancamento"."cartao_id" is null) = ("lancamento"."data_compra" is null) and ("lancamento"."cartao_id" is null or ("lancamento"."tipo" = 'despesa' and "lancamento"."forma_pagamento" = 'cartao_credito'))),
	CONSTRAINT "lancamento_conta_ou_cartao" CHECK ("lancamento"."conta_id" is null or "lancamento"."cartao_id" is null),
	CONSTRAINT "lancamento_categoria" CHECK ("lancamento"."tipo" in ('transferencia', 'pagamento_fatura') or "lancamento"."categoria_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "lancamento_divisao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"lancamento_id" uuid NOT NULL,
	"integrante" text NOT NULL,
	"percentual_bp" integer,
	"valor_centavos" bigint,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "divisao_um_criterio" CHECK (("lancamento_divisao"."percentual_bp" is null) <> ("lancamento_divisao"."valor_centavos" is null)),
	CONSTRAINT "divisao_percentual" CHECK ("lancamento_divisao"."percentual_bp" is null or "lancamento_divisao"."percentual_bp" between 1 and 10000),
	CONSTRAINT "divisao_valor" CHECK ("lancamento_divisao"."valor_centavos" is null or "lancamento_divisao"."valor_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "lancamento_etiqueta" (
	"lancamento_id" uuid NOT NULL,
	"etiqueta_id" uuid NOT NULL,
	CONSTRAINT "lancamento_etiqueta_lancamento_id_etiqueta_id_pk" PRIMARY KEY("lancamento_id","etiqueta_id")
);
--> statement-breakpoint
CREATE TABLE "orcamento" (
	"categoria_id" uuid PRIMARY KEY NOT NULL,
	"limite_mensal_centavos" bigint NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "orcamento_limite" CHECK ("orcamento"."limite_mensal_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE "subcategoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"categoria_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subcategoria_categoria_id_nome_unique" UNIQUE("categoria_id","nome")
);
--> statement-breakpoint
ALTER TABLE "anexo" ADD CONSTRAINT "anexo_lancamento_id_lancamento_id_fk" FOREIGN KEY ("lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anexo" ADD CONSTRAINT "anexo_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_categoria_id_categoria_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categoria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_subcategoria_id_subcategoria_id_fk" FOREIGN KEY ("subcategoria_id") REFERENCES "public"."subcategoria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_caixa_id_caixa_id_fk" FOREIGN KEY ("caixa_id") REFERENCES "public"."caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_cartao_id_cartao_id_fk" FOREIGN KEY ("cartao_id") REFERENCES "public"."cartao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fatura" ADD CONSTRAINT "fatura_cartao_id_cartao_id_fk" FOREIGN KEY ("cartao_id") REFERENCES "public"."cartao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_categoria_id_categoria_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categoria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_subcategoria_id_subcategoria_id_fk" FOREIGN KEY ("subcategoria_id") REFERENCES "public"."subcategoria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_caixa_id_caixa_id_fk" FOREIGN KEY ("caixa_id") REFERENCES "public"."caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_caixa_destino_id_caixa_id_fk" FOREIGN KEY ("caixa_destino_id") REFERENCES "public"."caixa"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_conta_destino_id_conta_id_fk" FOREIGN KEY ("conta_destino_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_cartao_id_cartao_id_fk" FOREIGN KEY ("cartao_id") REFERENCES "public"."cartao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_fatura_id_fatura_id_fk" FOREIGN KEY ("fatura_id") REFERENCES "public"."fatura"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_fatura_paga_id_fatura_id_fk" FOREIGN KEY ("fatura_paga_id") REFERENCES "public"."fatura"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_despesa_modelo_id_despesa_modelo_id_fk" FOREIGN KEY ("despesa_modelo_id") REFERENCES "public"."despesa_modelo"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_cancelado_por_usuario_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento_divisao" ADD CONSTRAINT "lancamento_divisao_lancamento_id_lancamento_id_fk" FOREIGN KEY ("lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento_etiqueta" ADD CONSTRAINT "lancamento_etiqueta_lancamento_id_lancamento_id_fk" FOREIGN KEY ("lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lancamento_etiqueta" ADD CONSTRAINT "lancamento_etiqueta_etiqueta_id_etiqueta_id_fk" FOREIGN KEY ("etiqueta_id") REFERENCES "public"."etiqueta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orcamento" ADD CONSTRAINT "orcamento_categoria_id_categoria_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categoria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "orcamento" ADD CONSTRAINT "orcamento_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subcategoria" ADD CONSTRAINT "subcategoria_categoria_id_categoria_id_fk" FOREIGN KEY ("categoria_id") REFERENCES "public"."categoria"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_um_pagamento_por_fatura" ON "lancamento" USING btree ("fatura_paga_id") WHERE "lancamento"."fatura_paga_id" is not null and "lancamento"."status" <> 'cancelado';--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_modelo_competencia" ON "lancamento" USING btree ("despesa_modelo_id","competencia") WHERE "lancamento"."despesa_modelo_id" is not null;--> statement-breakpoint
CREATE INDEX "lancamento_vencimento" ON "lancamento" USING btree ("vencimento");--> statement-breakpoint
CREATE INDEX "lancamento_competencia" ON "lancamento" USING btree ("competencia");--> statement-breakpoint
CREATE INDEX "lancamento_fatura" ON "lancamento" USING btree ("fatura_id");