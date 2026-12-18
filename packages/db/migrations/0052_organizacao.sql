-- Multi-tenant, etapa 1 (aditiva): organizacao e participacao das pessoas.
-- Nada e apagado nem renomeado: usuario continua com papel/perfil ate a etapa 5.
-- Cada pessoa passa a ter uma participacao na organizacao "DJ BOSS" com o papel e o perfil que ja tem hoje.
CREATE TABLE "organizacao" (
    "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
    "nome" text NOT NULL,
    "ativo" boolean DEFAULT true NOT NULL,
    "criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "membro_organizacao" (
    "organizacao_id" uuid NOT NULL,
    "usuario_id" uuid NOT NULL,
    "papel" "papel" NOT NULL,
    "perfil_id" uuid,
    "ativo" boolean DEFAULT true NOT NULL,
    "entrou_em" timestamp with time zone DEFAULT now() NOT NULL,
    "saiu_em" timestamp with time zone,
    CONSTRAINT "membro_organizacao_organizacao_id_usuario_id_pk" PRIMARY KEY("organizacao_id","usuario_id"),
    CONSTRAINT "membro_organizacao_organizacao_id_organizacao_id_fk" FOREIGN KEY ("organizacao_id") REFERENCES "public"."organizacao"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "membro_organizacao_usuario_id_usuario_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuario"("id") ON DELETE no action ON UPDATE no action,
    CONSTRAINT "membro_organizacao_perfil_id_perfil_acesso_id_fk" FOREIGN KEY ("perfil_id") REFERENCES "public"."perfil_acesso"("id") ON DELETE no action ON UPDATE no action
);
--> statement-breakpoint
ALTER TABLE "organizacao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "membro_organizacao" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE TRIGGER auditar_organizacao AFTER INSERT OR UPDATE OR DELETE ON organizacao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_membro_organizacao AFTER INSERT OR UPDATE OR DELETE ON membro_organizacao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- Preenchimento: uma organizacao "DJ BOSS" e a participacao de cada pessoa ja cadastrada,
-- com o papel e o perfil que ela tem hoje (nada muda no comportamento atual).
INSERT INTO "organizacao" ("nome") VALUES ('DJ BOSS');
--> statement-breakpoint
INSERT INTO "membro_organizacao" ("organizacao_id", "usuario_id", "papel", "perfil_id")
SELECT o.id, u.id, u.papel, u.perfil_id FROM "usuario" u CROSS JOIN "organizacao" o WHERE o.nome = 'DJ BOSS';
