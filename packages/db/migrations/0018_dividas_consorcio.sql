CREATE TABLE "simulacao_consorcio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"parametros" jsonb NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD COLUMN "valor_financiado_centavos" bigint;--> statement-breakpoint
ALTER TABLE "simulacao_consorcio" ADD CONSTRAINT "simulacao_consorcio_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "despesa_modelo" ADD CONSTRAINT "despesa_modelo_financiado" CHECK ("despesa_modelo"."valor_financiado_centavos" is null or "despesa_modelo"."valor_financiado_centavos" > 0);
--> statement-breakpoint
CREATE TRIGGER auditar_simulacao_consorcio AFTER INSERT OR UPDATE OR DELETE ON simulacao_consorcio FOR EACH ROW EXECUTE FUNCTION auditar();--> statement-breakpoint

-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END $$;