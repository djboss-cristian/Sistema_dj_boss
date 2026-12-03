ALTER TYPE "public"."provedor_banco" ADD VALUE 'csv';--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD COLUMN "repasse_id" uuid;--> statement-breakpoint
ALTER TABLE "transacao_bancaria" ADD CONSTRAINT "transacao_bancaria_repasse_id_repasse_id_fk" FOREIGN KEY ("repasse_id") REFERENCES "public"."repasse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transacao_bancaria_repasse" ON "transacao_bancaria" USING btree ("repasse_id") WHERE "transacao_bancaria"."repasse_id" is not null;