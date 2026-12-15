-- Pivot multi-artista (item 45): vendedor pode acessar financeiro PESSOAL (PF),
-- mas continua bloqueado no financeiro PJ da agência. A trava anterior ("vendedor
-- sem financeiro nenhum") vira "vendedor sem financeiro PJ / sem relatorios_financeiros".
-- A separação PJ/PF é feita no nível de serviço (escopo); aqui liberamos a permissão
-- de módulo "financeiro" para vendedor (para PF) mantendo relatorios_financeiros bloqueado.

-- 1) Relaxa o CHECK do perfil: vendedor não pode ter relatorios_financeiros, mas pode ter financeiro (para PF).
ALTER TABLE "perfil_acesso" DROP CONSTRAINT IF EXISTS "perfil_acesso_vendedor_sem_financeiro";
--> statement-breakpoint
ALTER TABLE "perfil_acesso" ADD CONSTRAINT "perfil_acesso_vendedor_sem_financeiro_pj"
  CHECK ("perfil_acesso"."base" <> 'vendedor' OR coalesce("perfil_acesso"."niveis" ->> 'relatorios_financeiros', 'nenhum') = 'nenhum');
--> statement-breakpoint

-- 2) Recria gatilho: vendedor não pode ganhar relatorios_financeiros (financeiro é permitido para PF).
CREATE OR REPLACE FUNCTION vendedor_sem_financeiro() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p papel;
BEGIN
  SELECT papel INTO p FROM usuario WHERE id = NEW.usuario_id;
  IF p = 'vendedor' AND NEW.modulo = 'relatorios_financeiros' AND NEW.nivel <> 'nenhum' THEN
    RAISE EXCEPTION 'vendedor não pode ter acesso a Relatórios financeiros';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- 3) Ao virar vendedor, revoga só relatorios_financeiros (mantém financeiro para PF).
CREATE OR REPLACE FUNCTION papel_vendedor_sem_financeiro() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.papel = 'vendedor' AND OLD.papel IS DISTINCT FROM 'vendedor' THEN
    DELETE FROM permissao_modulo WHERE usuario_id = NEW.id AND modulo = 'relatorios_financeiros';
  END IF;
  RETURN NEW;
END;
$$;
