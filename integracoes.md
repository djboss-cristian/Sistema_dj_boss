# Integrações e assistente com IA

## System One
- Importação de exportação de shows, por arquivo (não há conexão direta).
- Prévia de tudo que será criado e atualizado, com confirmação antes de gravar.
- Atualiza repetidos a partir de novembro.
- Dados da agência: contatos de contratantes e casas que pertencem à agência não são importados até parecer jurídico. Só entram dados de shows que o próprio artista realizou.

## Open Finance
- Ver o arquivo financeiro.md, seção Conciliação e Open Finance.

## Outras integrações
- Trello: sincronização do quadro de shows como visualização para a equipe, enquanto a equipe não migra. Fase posterior.
- Exportações para contabilidade: PDF, XLSX e CSV.
- WhatsApp: manual por link wa.me na v1. Automação (Fase 9): envio pela API oficial do WhatsApp Cloud quando WHATSAPP_TOKEN e WHATSAPP_PHONE_NUMBER_ID existem; texto livre só com a janela de 24h aberta, senão volta ao envio manual.
- Instagram: link na bio com formulário. Automação (Fase 9): resposta a mensagens diretas pela API oficial quando INSTAGRAM_TOKEN e INSTAGRAM_USER_ID existem.

## Filtros e busca de dobras
- Filtros salvos e busca de dobras: Fase 5, sem IA.

## Assistente em linguagem natural (Fase 8)
- Traduz a pergunta em filtros.
- Mostra os critérios entendidos e pede confirmação antes do resultado.
- Consulta e sugere. Não envia mensagem, não fecha show e não altera cadastro sem confirmação.
- Respeita as permissões: só responde com dados que o usuário pode ver.
- Envia ao modelo o mínimo necessário (cidade, datas, valores), nunca a lista completa de contatos.
- Cada resultado mostra a origem dos dados.
- Uso limitado por mês, com consumo visível na tela.
- Exemplo de pergunta: "casas do Paraná sem show há 6 meses que abrem no domingo".