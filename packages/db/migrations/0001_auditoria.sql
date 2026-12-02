-- Auditoria imutável: toda inclusão, alteração e exclusão guarda quem fez, quando e o quê.
-- O servidor informa o usuário com: select set_config('app.usuario_id', '<uuid>', true)

CREATE FUNCTION auditar() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_usuario uuid := nullif(current_setting('app.usuario_id', true), '')::uuid;
  v_antes jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  v_depois jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
BEGIN
  INSERT INTO auditoria (usuario_id, tabela, registro_id, acao, antes, depois)
  VALUES (
    v_usuario,
    TG_TABLE_NAME,
    coalesce(v_depois ->> 'id', v_antes ->> 'id', v_depois ->> 'chave', v_antes ->> 'chave'),
    TG_OP,
    v_antes,
    v_depois
  );
  RETURN coalesce(NEW, OLD);
END;
$$;
--> statement-breakpoint
CREATE FUNCTION auditoria_imutavel() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'O registro de auditoria é imutável.';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER auditoria_sem_alteracao BEFORE UPDATE OR DELETE ON auditoria
  FOR EACH ROW EXECUTE FUNCTION auditoria_imutavel();
--> statement-breakpoint
CREATE TRIGGER auditoria_sem_truncate BEFORE TRUNCATE ON auditoria
  FOR EACH STATEMENT EXECUTE FUNCTION auditoria_imutavel();
--> statement-breakpoint
-- No financeiro nada é excluído fisicamente: desativar ou cancelar com motivo.
CREATE FUNCTION bloquear_exclusao() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Registro de % não pode ser excluído. Desative ou cancele com motivo.', TG_TABLE_NAME;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER caixa_sem_exclusao BEFORE DELETE ON caixa FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER conta_sem_exclusao BEFORE DELETE ON conta FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER cartao_sem_exclusao BEFORE DELETE ON cartao FOR EACH ROW EXECUTE FUNCTION bloquear_exclusao();
--> statement-breakpoint
CREATE TRIGGER auditar_usuario AFTER INSERT OR UPDATE OR DELETE ON usuario FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_permissao_modulo AFTER INSERT OR UPDATE OR DELETE ON permissao_modulo FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_delegacao AFTER INSERT OR UPDATE OR DELETE ON delegacao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_configuracao AFTER INSERT OR UPDATE OR DELETE ON configuracao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_caixa AFTER INSERT OR UPDATE OR DELETE ON caixa FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_conta AFTER INSERT OR UPDATE OR DELETE ON conta FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_cartao AFTER INSERT OR UPDATE OR DELETE ON cartao FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_cliente AFTER INSERT OR UPDATE OR DELETE ON cliente FOR EACH ROW EXECUTE FUNCTION auditar();
--> statement-breakpoint
CREATE TRIGGER auditar_transferencia_carteira AFTER INSERT OR UPDATE OR DELETE ON transferencia_carteira FOR EACH ROW EXECUTE FUNCTION auditar();
