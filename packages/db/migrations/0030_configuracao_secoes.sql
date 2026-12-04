-- Contador (valor), internet, Starlink, operadora e ajuda de aluguel saem da Configuração e viram despesas fixas normais.
-- Para cada valor já preenchido, cria um modelo mensal (despesa_modelo) na categoria Administrativo (PJ), caixa Operacional PJ.
-- Marcador estável: chave_configuracao (única). Quem já tem modelo ou categoria equivalente não é tocado, então rodar de novo não duplica.
-- A linha antiga continua em "configuracao". Os lançamentos do mês são gerados pelo app ao abrir o Financeiro.
INSERT INTO "despesa_modelo" ("tipo", "descricao", "categoria_id", "subcategoria_id", "caixa_id", "forma_pagamento", "valor_centavos", "dia_vencimento", "inicio", "chave_configuracao", "criado_por")
SELECT x."tipo", x."descricao", x."categoria_id", x."subcategoria_id", x."caixa_id", x."forma_pagamento", x."valor_centavos", x."dia_vencimento", x."inicio", x."chave", x."criado_por"
FROM (
  SELECT
    'fixa_mensal'::"tipo_despesa" AS "tipo",
    m."descricao" AS "descricao",
    cat."id" AS "categoria_id",
    sub."id" AS "subcategoria_id",
    cx."id" AS "caixa_id",
    'boleto'::"forma_pagamento" AS "forma_pagamento",
    (c."valor"->>'valorCentavos')::integer AS "valor_centavos",
    greatest(1, least(31, coalesce((c."valor"->>'dia')::integer, 10))) AS "dia_vencimento",
    date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date AS "inicio",
    c."chave" AS "chave",
    coalesce(c."atualizado_por", (SELECT u."id" FROM "usuario" u ORDER BY u."criado_em" LIMIT 1)) AS "criado_por"
  FROM "configuracao" c
  JOIN (VALUES
    ('contador', 'Contador', 'Contador'),
    ('internet', 'Internet', 'Internet'),
    ('starlink', 'Starlink', 'Starlink'),
    ('operadora', 'Operadora', 'Operadora'),
    ('ajuda_aluguel', 'Ajuda de aluguel', 'Ajuda de aluguel')
  ) AS m("chave", "descricao", "subcategoria") ON m."chave" = c."chave"
  JOIN "categoria" cat ON cat."nome" = 'Administrativo' AND cat."tipo" = 'despesa' AND cat."escopo" = 'pj'
  LEFT JOIN "subcategoria" sub ON sub."categoria_id" = cat."id" AND sub."nome" = m."subcategoria"
  JOIN LATERAL (
    SELECT k."id" FROM "caixa" k WHERE k."tipo" = 'operacional_pj' AND k."ativo" ORDER BY k."criado_em" LIMIT 1
  ) cx ON true
  WHERE jsonb_typeof(c."valor") = 'object'
    AND jsonb_typeof(c."valor"->'valorCentavos') = 'number'
    AND (c."valor"->>'valorCentavos')::numeric > 0
    AND (c."valor"->>'valorCentavos')::numeric <= 2147483647
    AND NOT EXISTS (SELECT 1 FROM "despesa_modelo" d WHERE d."chave_configuracao" = c."chave")
) x
WHERE x."criado_por" IS NOT NULL;
--> statement-breakpoint
-- RLS em todas as tabelas (a API pública do Supabase não lê nem grava nada).
DO $$ DECLARE t record; BEGIN FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t.tablename); END LOOP; END $$;
