CREATE TYPE "public"."forma_correcao" AS ENUM('percentual', 'valor');--> statement-breakpoint
CREATE TYPE "public"."tipo_ajuste" AS ENUM('juros', 'multa', 'desconto', 'correcao');--> statement-breakpoint
ALTER TABLE "lancamento" DROP CONSTRAINT "lancamento_valor_positivo";--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD COLUMN "correcao_forma" "forma_correcao";--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD COLUMN "correcao_valor" integer;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD COLUMN "correcao_ciclo_aplicado" integer;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "ajuste_de_id" uuid;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "tipo_ajuste" "tipo_ajuste";--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_ajuste_de_id_lancamento_id_fk" FOREIGN KEY ("ajuste_de_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lancamento_ajuste_tipo" ON "lancamento" USING btree ("ajuste_de_id","tipo_ajuste") WHERE "lancamento"."ajuste_de_id" is not null and "lancamento"."status" <> 'cancelado';--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_correcao" CHECK (("despesa_modelo"."correcao_forma" is null) = ("despesa_modelo"."correcao_valor" is null) and ("despesa_modelo"."correcao_valor" is null or "despesa_modelo"."correcao_valor" > 0));--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_ajuste" CHECK (("lancamento"."ajuste_de_id" is null) = ("lancamento"."tipo_ajuste" is null));--> statement-breakpoint
ALTER TABLE "lancamento" ADD CONSTRAINT "lancamento_valor_positivo" CHECK ("lancamento"."valor_centavos" is null or "lancamento"."valor_centavos" > 0 or ("lancamento"."tipo_ajuste" = 'desconto' and "lancamento"."valor_centavos" < 0));