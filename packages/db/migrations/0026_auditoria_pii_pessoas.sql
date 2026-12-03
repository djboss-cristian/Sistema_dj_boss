-- Redação de PII na auditoria (pessoas): acrescenta pix, contato de emergência, nascimento e foto.
-- Os nomes continuam legíveis para a linha do tempo da auditoria.
-- Mantém rastreabilidade (quem, quando, tabela, ação, registro) sem armazenar PII em claro.
CREATE OR REPLACE FUNCTION auditar() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_usuario uuid := nullif(current_setting('app.usuario_id', true), '')::uuid;
  v_antes jsonb := CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END;
  v_depois jsonb := CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END;
  v_pii text[] := ARRAY[
    'cnpj', 'cpf', 'documento', 'rg',
    'email', 'whatsapp', 'telefone', 'celular',
    'endereco', 'logradouro', 'numero', 'complemento', 'bairro', 'cep',
    'nome_fantasia', 'razao_social', 'responsavel_nome',
    'chave_pix', 'dados_bancarios',
    'p256dh', 'auth', 'endpoint',
    'senha', 'password', 'token', 'secret',
    'pix', 'emergencia_nome', 'emergencia_telefone', 'nascimento', 'foto_caminho'
  ];
  k text;
BEGIN
  -- Remove PII dos snapshots
  IF v_antes IS NOT NULL THEN
    FOREACH k IN ARRAY v_pii LOOP
      v_antes := v_antes - k;
    END LOOP;
  END IF;
  IF v_depois IS NOT NULL THEN
    FOREACH k IN ARRAY v_pii LOOP
      v_depois := v_depois - k;
    END LOOP;
  END IF;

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
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
