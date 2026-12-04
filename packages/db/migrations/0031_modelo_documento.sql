-- Vários modelos por tipo de documento (riders, room list, flight list, checklist), um marcado como padrão.
CREATE TABLE "modelo_documento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tipo" text NOT NULL,
	"nome" text NOT NULL,
	"conteudo" jsonb NOT NULL,
	"padrao" boolean DEFAULT false NOT NULL,
	"arquivado" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modelo_documento_nome" UNIQUE("tipo","nome"),
	CONSTRAINT "modelo_documento_tipo" CHECK ("modelo_documento"."tipo" in ('rider_camarim', 'rider_tecnico', 'rider_efeitos', 'room_list', 'flight_list', 'checklist'))
);
--> statement-breakpoint
ALTER TABLE "modelo_documento" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE UNIQUE INDEX "modelo_documento_padrao" ON "modelo_documento" USING btree ("tipo") WHERE "modelo_documento"."padrao" and not "modelo_documento"."arquivado";
--> statement-breakpoint
CREATE TRIGGER auditar_modelo_documento AFTER INSERT OR UPDATE OR DELETE ON modelo_documento FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- O valor atual de cada item da Configuração vira o modelo "Padrão" do tipo. A linha antiga continua em "configuracao".
-- Rodar de novo não duplica: tipo que já tem algum modelo não é tocado.
INSERT INTO "modelo_documento" ("tipo", "nome", "conteudo", "padrao")
SELECT c."chave", 'Padrão', c."valor", true
FROM "configuracao" c
WHERE c."chave" IN ('rider_camarim', 'rider_tecnico', 'rider_efeitos', 'room_list', 'flight_list')
  AND (
    (c."chave" LIKE 'rider\_%' AND jsonb_typeof(c."valor") = 'string' AND btrim(c."valor" #>> '{}') <> '')
    OR (c."chave" IN ('room_list', 'flight_list') AND jsonb_typeof(c."valor") = 'array' AND jsonb_array_length(c."valor") > 0)
  )
  AND NOT EXISTS (SELECT 1 FROM "modelo_documento" m WHERE m."tipo" = c."chave");
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
