CREATE TABLE "importacao_system_one" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome_arquivo" text NOT NULL,
	"criados" integer NOT NULL,
	"atualizados" integer NOT NULL,
	"ignorados" integer NOT NULL,
	"importado_por" uuid NOT NULL,
	"importado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "importacao_system_one_contagens" CHECK ("importacao_system_one"."criados" >= 0 and "importacao_system_one"."atualizados" >= 0 and "importacao_system_one"."ignorados" >= 0)
);
--> statement-breakpoint
ALTER TABLE "evento" ADD COLUMN "system_one_id" text;--> statement-breakpoint
ALTER TABLE "evento" ADD COLUMN "sem_financeiro" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "importacao_system_one" ADD CONSTRAINT "importacao_system_one_importado_por_usuario_id_fk" FOREIGN KEY ("importado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "evento_system_one" ON "evento" USING btree ("system_one_id") WHERE "evento"."system_one_id" is not null;--> statement-breakpoint
CREATE TRIGGER importacao_system_one_sem_exclusao BEFORE DELETE ON importacao_system_one FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();--> statement-breakpoint
CREATE TRIGGER auditar_importacao_system_one AFTER INSERT OR UPDATE OR DELETE ON importacao_system_one FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint

-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;