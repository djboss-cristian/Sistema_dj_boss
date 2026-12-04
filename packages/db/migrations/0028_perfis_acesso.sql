-- Perfis de acesso: o dono define conjuntos de permissões (ex.: "Filmmaker") e liga cada pessoa a um.
-- A base (financeiro | vendedor | producao) define as travas: perfil de vendedor nunca tem Financeiro
-- nem Relatórios financeiros (vale aqui, na regra e no gatilho de permissao_modulo).
CREATE TABLE "perfil_acesso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"base" "papel" NOT NULL,
	"niveis" jsonb NOT NULL,
	"arquivado" boolean DEFAULT false NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "perfil_acesso_nome_unique" UNIQUE("nome"),
	CONSTRAINT "perfil_acesso_base" CHECK ("perfil_acesso"."base" <> 'dono'),
	CONSTRAINT "perfil_acesso_vendedor_sem_financeiro" CHECK ("perfil_acesso"."base" <> 'vendedor' OR (coalesce("perfil_acesso"."niveis" ->> 'financeiro', 'nenhum') = 'nenhum' AND coalesce("perfil_acesso"."niveis" ->> 'relatorios_financeiros', 'nenhum') = 'nenhum'))
);
--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "perfil_id" uuid;
--> statement-breakpoint
ALTER TABLE "usuario" ADD COLUMN "permissoes_ajustadas" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "usuario" ADD CONSTRAINT "usuario_perfil_id_perfil_acesso_id_fk" FOREIGN KEY ("perfil_id") REFERENCES "public"."perfil_acesso"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE TRIGGER auditar_perfil_acesso AFTER INSERT OR UPDATE OR DELETE ON perfil_acesso FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
-- O gatilho passa a recusar também Relatórios financeiros para o vendedor.
-- Compara como texto para não depender do valor novo do enum dentro da função.
CREATE OR REPLACE FUNCTION vendedor_sem_financeiro() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.modulo::text IN ('financeiro', 'relatorios_financeiros') AND NEW.nivel <> 'nenhum'
     AND EXISTS (SELECT 1 FROM usuario WHERE id = NEW.usuario_id AND papel = 'vendedor') THEN
    RAISE EXCEPTION 'Vendedor não pode ter acesso ao Financeiro nem aos Relatórios financeiros.';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION papel_vendedor_sem_financeiro() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.papel = 'vendedor' AND EXISTS (
       SELECT 1 FROM permissao_modulo
        WHERE usuario_id = NEW.id AND modulo::text IN ('financeiro', 'relatorios_financeiros') AND nivel <> 'nenhum') THEN
    RAISE EXCEPTION 'Tire o acesso ao Financeiro e aos Relatórios financeiros antes de tornar a pessoa vendedora.';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
-- Perfis iniciais, iguais às permissões padrão de cada papel (PERMISSOES_PADRAO em packages/core/src/acesso.ts).
INSERT INTO perfil_acesso (nome, base, niveis) VALUES
  ('Financeiro', 'financeiro', '{"financeiro":"editar","crm":"nenhum","eventos":"nenhum","producao":"nenhum","relatorios":"ver","relatorios_financeiros":"ver","assistente":"ver"}'),
  ('Vendedor', 'vendedor', '{"financeiro":"nenhum","crm":"editar","eventos":"ver","producao":"nenhum","relatorios":"nenhum","relatorios_financeiros":"nenhum","assistente":"ver"}'),
  ('Produção', 'producao', '{"financeiro":"nenhum","crm":"nenhum","eventos":"ver","producao":"editar","relatorios":"nenhum","relatorios_financeiros":"nenhum","assistente":"ver"}')
ON CONFLICT (nome) DO NOTHING;
--> statement-breakpoint
-- Quem já via Financeiro continua vendo os relatórios financeiros que via antes:
-- Relatórios financeiros = nível atual de Relatórios, para quem tem Financeiro ≥ ver.
INSERT INTO permissao_modulo (usuario_id, modulo, nivel)
SELECT r.usuario_id, 'relatorios_financeiros', r.nivel
  FROM permissao_modulo r
  JOIN permissao_modulo f ON f.usuario_id = r.usuario_id AND f.modulo = 'financeiro' AND f.nivel <> 'nenhum'
  JOIN usuario u ON u.id = r.usuario_id AND u.papel <> 'vendedor'
 WHERE r.modulo = 'relatorios' AND r.nivel <> 'nenhum'
ON CONFLICT (usuario_id, modulo) DO NOTHING;
--> statement-breakpoint
-- Cada pessoa fica ligada ao perfil do seu papel. Quem já tinha permissões diferentes do perfil
-- fica marcado como "ajustado", para que editar o perfil não apague o que o dono já tinha definido.
UPDATE usuario u
   SET perfil_id = p.id,
       permissoes_ajustadas = EXISTS (
         SELECT 1 FROM jsonb_each_text(p.niveis) n
           LEFT JOIN permissao_modulo pm ON pm.usuario_id = u.id AND pm.modulo::text = n.key
          WHERE coalesce(pm.nivel::text, 'nenhum') <> n.value)
  FROM perfil_acesso p
 WHERE u.papel <> 'dono'
   AND u.perfil_id IS NULL
   AND p.nome = CASE u.papel WHEN 'financeiro' THEN 'Financeiro' WHEN 'vendedor' THEN 'Vendedor' WHEN 'producao' THEN 'Produção' END;
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
