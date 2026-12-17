# Fases, regras gerais e arquitetura

## Objetivo e escopo da v1
Objetivo organizar a operação atual e reduzir a dependência de tarefas manuais, para que o dono acompanhe a empresa por relatórios e indicadores.

Prioridades, em ordem
1. Financeiro independente.
2. Eventos e agenda.
3. Produção (ficha do evento).
4. CRM com carteiras por vendedor.
5. Simulador de show.
6. Relatórios e exportações.
7. Importações (System One e Open Finance).
8. Assistente com IA.

Fora da v1 agência multi-artista, conteúdo e Instagram, métricas de streaming, Trello como fonte principal. A arquitetura deve permitir expansão futura, mas isso não é para construir agora.

Abas da v1 Painel do dia, Financeiro, Eventos e agenda, CRM, Produção, Configuração, Usuários e permissões (só administrador) e Relatórios.

## Regras gerais
- Auditoria todo lançamento e alteração guarda quem fez e quando. Histórico imutável.
- Nada é excluído fisicamente no financeiro. Cancelamento com motivo.
- Lixo residual pode ser apagado: o expurgo da lixeira após o prazo, dados de teste/seed, "Zerar dados" (admin, com confirmação), arquivos órfãos, importações que falharam por inteiro, logs, crons antigos, tokens expirados e duplicatas exatas mantendo a sobrevivente. Todo expurgo deixa auditoria do que saiu.
- Valores em centavos (inteiros) ou decimal exato. Nunca float.
- Fuso AmericaSao_Paulo. Moeda BRL. Idioma português (Brasil).
- Datas em listas e cards DDMM - Nome do show.
- LGPD em todo o sistema.

## Arquitetura técnica
- Modular financeiro, eventos, produção, CRM, simulador, relatórios, integrações e IA em pacotes separados, com contratos claros. O CRM pode ser desligado sem quebrar os demais.
- PWA funciona offline para lançamentos no celular e sincroniza quando a conexão volta.
- Banco relacional com migrações versionadas. Controle de acesso aplicado no servidor.
- Banco e hospedagem na nuvem, com servidor em São Paulo e backup diário. Escolha na Fase 0, com aprovação do dono.
- Testes automatizados obrigatórios para as regras financeiras e de permissão fatura sem duplicidade, comissão de 20%, margem e rateio, repasse de quarta, dobra sem alerta, filtro de 6 meses, carteira isolada entre vendedores e financeiro invisível sem permissão.
- Seed com dados fictícios. Nenhum dado real em desenvolvimento.
- Segredos em variáveis de ambiente. Nunca no código.

## Fases

Fase 0 Plano
- Escrever o plano por fase, a stack, o fornecedor de nuvem e o modelo de dados, em documento curto. Aguardar aprovação.
- Skill superpowerswriting-plans.

Fase 1 Base e acesso
- Login com dois fatores, permissões por módulo, carteiras, tema claro e escuro, PWA, segurança básica, cadastro de caixas, contas e cartões.
- Skills anthropic-skillsfrontend-design, anthropic-skillsdesign-system, superpowerstest-driven-development.

Fase 2 Financeiro
- Lançamentos, tipos de despesa, pendente de valor, regra da fatura, fluxo de caixa, custo mensal, alertas de orçamento, configuração.
- Skill superpowerstest-driven-development (obrigatória para as regras).

Fase 3 Eventos e agenda
- Eventos, agenda, status verde e amarelo, dobras, margem por show, comissão e repasse de quarta.

Fase 4 Produção
- Ficha do evento, checklists, anexos, botões de WhatsApp e Waze, minutas de hotel, documento final em PDF e .docx.
- Skills anthropic-skillsfrontend-design, anthropic-skillspdf, anthropic-skillsdocx.

Fase 5 CRM, contratos e simulador
- Ficha do cliente, consulta de CNPJ, importação de planilha, etiquetas, carteiras, funil, holds, tabela de cachês, formulário, filtros salvos, busca de dobras, simulador com marcador, contrato a partir de modelo, parcelas a receber, pós-venda e reativação.
- Skills anthropic-skillsfrontend-design, superpowerstest-driven-development.

Fase 6 Importações
- System One por arquivo, com prévia. Open Finance por agregador, com aviso de consentimento. Trello depois.

Fase 7 Relatórios e exportações
- Diários, semanais e mensais, painel de dívidas, simulador de consórcio, exportações, resumo semanal.
- Skills dataviz (gráficos), anthropic-skillsxlsx (planilhas), anthropic-skillspdf (relatórios).

Fase 8 Assistente com IA
- Linguagem natural para filtros e busca, com confirmação de critérios e respeito às permissões.

Fase 9 Posterior
- WhatsApp e Instagram automáticos, integração bancária ampliada.

Em toda fase
- Ao final, rodar os testes, mostrar o que foi feito, listar pendências e aguardar validação antes de seguir.
- Antes de declarar a fase pronta superpowersverification-before-completion.
- Em caso de erro superpowerssystematic-debugging.
- Antes de começar, confirmar quais skills estão instaladas. Se alguma faltar, avisar antes de seguir.

## Decisões já tomadas (não reabrir)
- Uma aplicação responsiva e instalável (PWA).
- Login individual, permissões por módulo, carteiras por vendedor, administrador com visão total.
- Financeiro com três caixas, cartões separados, fatura nunca como despesa.
- Margem 60% para vale a pena, 50% a 60% com ressalva, abaixo de 50% não vale.
- Hospedagem fora do simulador. Alimentação sempre incluída.
- Ficha do evento com versão para o grupo sem cachê.
- Design padrão único com linguagem de Mobills e Organizze (financeiro), Pipedrive (CRM) e Trello (produção). Tema claro padrão, paleta terra e verde com dourado, facilidade com botões grandes e linguagem simples.
- Dobras filtros na Fase 5. Assistente com IA na Fase 8.

## O que não fazer
- Não construir agência multi-artista.
- Não integrar o banco antes da escolha do agregador.
- Não tratar a fatura do cartão como despesa.
- Não gerar alerta de conflito em dobras normais.
- Não contar como confirmado show amarelo.
- Não usar dados da agência sem parecer jurídico.
- Não mostrar cachê, comissão ou margem na proposta externa ou na versão do grupo.
- Não enviar mensagens em massa pelo WhatsApp.
- Não armazenar senha de banco, número completo de cartão ou dado sensível sem necessidade.
- Não criar funcionalidades fora das prioridades sem perguntar antes.