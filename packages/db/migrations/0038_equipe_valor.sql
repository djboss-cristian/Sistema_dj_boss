-- Equipe do show com valor: pessoa cadastrada (ficha de Pessoas), valor combinado e a despesa prevista ligada.
-- Aditiva: as linhas antigas (usuário do sistema ou nome livre) continuam válidas na regra nova.
ALTER TABLE "evento_equipe" ADD COLUMN "pessoa_id" uuid;
--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD COLUMN "valor_centavos" bigint;
--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD COLUMN "lancamento_id" uuid;
--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD CONSTRAINT "evento_equipe_pessoa_id_pessoa_id_fk" FOREIGN KEY ("pessoa_id") REFERENCES "public"."pessoa"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD CONSTRAINT "evento_equipe_lancamento_id_lancamento_id_fk" FOREIGN KEY ("lancamento_id") REFERENCES "public"."lancamento"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Exatamente um entre usuário do sistema, pessoa cadastrada e nome livre.
ALTER TABLE "evento_equipe" DROP CONSTRAINT "evento_equipe_pessoa";
--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD CONSTRAINT "evento_equipe_pessoa" CHECK (num_nonnulls("evento_equipe"."usuario_id", "evento_equipe"."pessoa_id", "evento_equipe"."nome") = 1);
--> statement-breakpoint
ALTER TABLE "evento_equipe" ADD CONSTRAINT "evento_equipe_valor_positivo" CHECK ("evento_equipe"."valor_centavos" is null or "evento_equipe"."valor_centavos" > 0);
--> statement-breakpoint
CREATE UNIQUE INDEX "evento_equipe_pessoa_unica" ON "evento_equipe" USING btree ("evento_id","pessoa_id") WHERE "evento_equipe"."pessoa_id" is not null;
--> statement-breakpoint
CREATE UNIQUE INDEX "evento_equipe_lancamento" ON "evento_equipe" USING btree ("lancamento_id") WHERE "evento_equipe"."lancamento_id" is not null;
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
