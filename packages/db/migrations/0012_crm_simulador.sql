CREATE TABLE "cidade_local" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chave" text NOT NULL,
	"cidade" text NOT NULL,
	"uf" varchar(2),
	"lat_micro" integer,
	"lon_micro" integer,
	"origem" varchar(10) NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cidade_local_origem" CHECK ("cidade_local"."origem" in ('osm', 'manual', 'nao_achada')),
	CONSTRAINT "cidade_local_coordenadas" CHECK ("cidade_local"."origem" = 'nao_achada' or ("cidade_local"."lat_micro" between -90000000 and 90000000 and "cidade_local"."lon_micro" between -180000000 and 180000000))
);
--> statement-breakpoint
CREATE TABLE "filtro_salvo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"usuario_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"criterios" jsonb NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "filtro_salvo_nome" UNIQUE("usuario_id","nome"),
	CONSTRAINT "filtro_salvo_nome_vazio" CHECK (length(trim("filtro_salvo"."nome")) > 0)
);
--> statement-breakpoint
CREATE TABLE "modelo_outros" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"itens" jsonb NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "modelo_outros_nome" CHECK (length(trim("modelo_outros"."nome")) > 0)
);
--> statement-breakpoint
CREATE TABLE "rota_salva" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"origem" text NOT NULL,
	"destino" text NOT NULL,
	"segunda_cidade" text,
	"distancia_km" integer NOT NULL,
	"pedagios" jsonb NOT NULL,
	"ativo" boolean DEFAULT true NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rota_salva_distancia" CHECK ("rota_salva"."distancia_km" >= 0),
	CONSTRAINT "rota_salva_nome" CHECK (length(trim("rota_salva"."nome")) > 0)
);
--> statement-breakpoint
CREATE TABLE "simulacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"titulo" text NOT NULL,
	"cliente_id" uuid,
	"data" date NOT NULL,
	"cache_centavos" bigint NOT NULL,
	"entrada" jsonb NOT NULL,
	"criado_por" uuid NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizado_por" uuid,
	"atualizado_em" timestamp with time zone,
	CONSTRAINT "simulacao_cache" CHECK ("simulacao"."cache_centavos" > 0),
	CONSTRAINT "simulacao_titulo" CHECK (length(trim("simulacao"."titulo")) > 0)
);
--> statement-breakpoint
ALTER TABLE "cidade_local" ADD CONSTRAINT "cidade_local_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "filtro_salvo" ADD CONSTRAINT "filtro_salvo_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "modelo_outros" ADD CONSTRAINT "modelo_outros_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rota_salva" ADD CONSTRAINT "rota_salva_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_cliente_id_cliente_id_fk" FOREIGN KEY ("cliente_id") REFERENCES "public"."cliente"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_criado_por_usuario_id_fk" FOREIGN KEY ("criado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "simulacao" ADD CONSTRAINT "simulacao_atualizado_por_usuario_id_fk" FOREIGN KEY ("atualizado_por") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cidade_local_chave" ON "cidade_local" USING btree ("chave");--> statement-breakpoint
CREATE INDEX "simulacao_cliente" ON "simulacao" USING btree ("cliente_id");--> statement-breakpoint

-- Simulações, rotas, modelos e localizações não são apagados (rota e modelo saem da lista com "ativo").
-- Filtro salvo é preferência pessoal: quem salvou pode apagar.
CREATE TRIGGER simulacao_sem_exclusao BEFORE DELETE ON simulacao FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER rota_salva_sem_exclusao BEFORE DELETE ON rota_salva FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER modelo_outros_sem_exclusao BEFORE DELETE ON modelo_outros FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER cidade_local_sem_exclusao BEFORE DELETE ON cidade_local FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER auditar_simulacao AFTER INSERT OR UPDATE OR DELETE ON simulacao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_rota_salva AFTER INSERT OR UPDATE OR DELETE ON rota_salva FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_modelo_outros AFTER INSERT OR UPDATE OR DELETE ON modelo_outros FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_cidade_local AFTER INSERT OR UPDATE OR DELETE ON cidade_local FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint

-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
  END LOOP;
END;
$$;