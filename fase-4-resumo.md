# Fase 4: Produção (resumo)

Status: **aguardando aprovação do dono**. Plano e decisões: `plano-fase-4.md`.

## O que foi feito

### Ficha do show
- Uma ficha por show, criada na primeira vez que alguém a abre. Já nasce com nome, data, cidade, horário, casa e data de entrada vindos do show.
- Seções, na ordem da especificação:
  - cabeçalho com o logo do DJ Boss (sem logo de agência);
  - contatos de produção;
  - apresentação;
  - transporte;
  - hospedagem;
  - área técnica e camarim;
  - emergência;
  - observações e controle (última alteração e quem alterou, automático).
- **Status por campo e por contato**: confirmado, pendente ou não se aplica.
  - Campo novo nasce pendente e fica destacado em amarelo.
  - A contagem de pendentes aparece no topo da ficha e em cada cartão do quadro.
  - "Não se aplica" não conta como pendente.
- **Em cada seção**: checklist (feito, com quem e quando), anexos (foto ou PDF, até 10 MB; foto grande é reduzida no aparelho), observações e responsável.
- **Botões**:
  - WhatsApp (`https://wa.me/55DDDNUMERO`) nos contatos e telefones; o telefone é gravado normalizado e a tela aceita com ou sem máscara.
  - Waze nos endereços.
  - Site do hotel.
- **Minuta de hotel** na seção Hospedagem: pedido de reserva pronto para copiar, com hotel, entrada e saída, quartos e a equipe escalada. O artista entra como primeiro hóspede, com o nome para documentos da Configuração. Nunca leva valores.
- Nada é apagado: contato, item e anexo removidos ficam marcados como removidos. Tudo é auditado.

### Tela de Produção (quadro)
- Três colunas: **Sem ficha**, **Em edição** e **Pronta**.
- Um cartão por show de hoje em diante (shows cancelados ficam de fora), com o status do show, as pendências, o checklist e os anexos.
- Na página do show, o botão **Ficha de produção** aparece para quem pode ver a ficha.

### Documentos
- **Marcar como pronta** gera o **PDF da versão do grupo** e um link para compartilhar.
  - O PDF não leva cachê nem valores. Campos pendentes saem como "a confirmar" e campos "não se aplica" são omitidos.
  - O PDF tem botões clicáveis de WhatsApp, Waze e site.
  - O link funciona até **7 dias depois do show**. Gerar nova versão troca o link (o anterior para de funcionar) e dá para **desligar** o link antes.
  - Link vencido ou trocado responde "Este link da ficha expirou ou foi substituído".
  - Cada geração é uma versão numerada; as anteriores continuam guardadas.
- Alterar a ficha depois de pronta volta o status para "em edição" e mostra o aviso de **PDF desatualizado**.
- **.docx editável** só para baixar dentro do sistema: inclui checklist e anexos, e o cachê só para quem tem Financeiro. O link do grupo nunca entrega o .docx.

### Quem vê o quê (controlado no servidor)
| Quem | Fichas que vê | Edita | Cachê na ficha | .docx |
|---|---|---|---|---|
| Administrador | todas | sim | sim | sim |
| Quem tem Financeiro | todas | só se tiver Produção (editar) | sim | sim |
| Produção | só dos shows em que foi escalada | sim | **não** | sim |
| Vendedor | só dos shows que fechou, para consulta, a partir da página do show | não | não | não |

- O vendedor não vê o menu nem o quadro da Produção.
- Show cancelado: a ficha fica só para consulta.

### Banco (djboss-dev)
- Migrações 0007 e 0008 aplicadas: 7 tabelas novas (ficha, seção, campo, contato, checklist, anexo e documento), todas com RLS, auditoria e bloqueio de exclusão.
- Arquivos (anexos e PDFs) no bucket privado `producao` do Supabase. Anexos abrem por link que vale 1 minuto.

## Testes
- `npm test`: **212 de 212 passando** (20 arquivos; 33 novos da Fase 4), incluindo os obrigatórios:
  - a versão do grupo nunca contém cachê, valores ou dados financeiros, conferido no dado e no texto extraído do PDF gerado;
  - Produção só vê e edita fichas dos shows em que foi escalada; quem não foi escalado recebe "acesso negado";
  - contagem de pendentes, com "não se aplica" fora da conta;
  - link do WhatsApp com telefone normalizado e link do Waze com endereço codificado;
  - .docx só para quem tem permissão; o link do grupo só serve o PDF e para de funcionar 7 dias depois do show;
  - alterar ficha pronta volta para "em edição".
- `npm run typecheck`: sem erros. `npm run build`: concluído.
- **Conferido no navegador** com o show fictício "Rodeio da Serra (exemplo)":
  - quadro com as três colunas; a ficha passou de "Sem ficha" para "Pronta", com pendências e checklist no cartão;
  - ficha aberta com 26 pendentes; ao salvar a Apresentação (endereço e line-up confirmados, passagem de som "não se aplica") caiu para 23, com o botão Waze certo;
  - contato com telefone "(11) 98765-4321" gravado e botão `wa.me/5511987654321`; item de checklist marcado (1/1);
  - "Marcar como pronta" gerou o PDF; o link abre **sem login** (PDF, com `noindex`), vale até 12/12/2026 23:59 (7 dias depois do show) e um token falso responde 410;
  - o texto do PDF gerado não tem cachê, "R$" nem valores;
  - alterar a ficha pronta voltou para "Em edição" com o aviso de PDF desatualizado; a versão 2 trocou o link e o link da versão 1 passou a responder 410;
  - .docx baixado pelo sistema (arquivo Word válido);
  - botão "Ficha de produção" na página do show; minuta de hotel com datas e a equipe escalada.
- Corrigido durante a conferência: a moldura dos botões do PDF encostava no texto de cima; a mensagem da versão 1 falava em "link anterior" sem haver um.
- Não conferido no navegador (coberto pelos testes): o acesso de vendedor e de Produção não escalada, porque exigiria entrar com outra conta.

### Logo (enviado pelo dono em 02/12/2026)
- Original guardado em `apps/web/public/marca/logo-original.webp`. Dele saíram duas versões recortadas, com fundo transparente: preta e branca, esta para o tema escuro.
- O logo aparece no cabeçalho da ficha na tela, no PDF do grupo e no .docx. O nome "DJ Boss" passou para o rodapé do PDF.
- Conferido: a ficha mostra o logo nos dois temas, e o PDF versão 3, baixado sem login, sai com o logo no cabeçalho. Testes: 214 de 214.

### Reorganização pedida pelo dono (02/12/2026)
Substitui o que está acima onde houver diferença.
- **Ordem igual à do PDF do grupo**: Produção, Apresentação, Transporte, Hospedagem, Área técnica e riders, Emergência, Observações e controle.
- **Status**:
  - um status por seção (confirmado, pendente ou não se aplica); seção "não se aplica" sai do PDF;
  - campo preenchido vira "Confirmado" sozinho;
  - só **horário do set, local e hotel** têm status próprio e contam no contador de pendências (a ficha nova começa com 3);
  - contatos não têm mais status.
- **Transporte**: seletor **Terrestre** (padrão; no PDF sai uma linha só) ou **Aéreo**. Saíram Cor e Confirmação antecipada.
  - Aéreo: lista de voos (nome, origem, voo, código de embarque e link opcional do cartão de embarque, que precisa começar com https://).
  - Abaixo, o bloco **"Motorista ou van após o voo"**: motorista, contato, veículo e placa.
  - Na tela, o bloco aéreo aparece só quando "Aéreo" está escolhido.
- **Hospedagem**: room list (tipo de quarto e quem fica), que também alimenta a minuta de hotel.
- **Riders**: três caixas do mesmo tamanho (camarim, técnico, efeitos), editáveis em cada show, com **Restaurar padrão**.
- **Configuração**: textos padrão dos três riders, room list e flight list da equipe fixa. A ficha nova já traz esses valores; cada show ajusta o que muda. Hoje estão com texto de EXEMPLO (pendência 14).
- **Emergência**: só controle interno. Não vai para o PDF do grupo; continua no .docx interno.
- **PDF do grupo**: um só, com a lista de voos de todos. Campo comum vazio não aparece; obrigatório vazio sai "a confirmar".
- Banco: migração 0009 aplicada no djboss-dev (status da seção). Valores antigos do transporte (van etc.) voltam para "Terrestre" ao abrir a ficha.
- Testes: `npm test` **237 de 237**; `npm run typecheck` sem erros.
- **Conferido no navegador** ("Rodeio da Serra (exemplo)"):
  - a ficha abre na ordem nova, com 3 pendentes;
  - escolher "Aéreo" mostra voos e motorista;
  - código ABC123, cartão e motorista foram salvos pela tela e continuaram lá depois de recarregar;
  - o PDF versão 4, baixado sem login, tem o voo com código e botão do cartão, o bloco do motorista, a room list e os 3 riders, e não tem a Emergência;
  - a Configuração mostra os 3 riders e as 2 listas com o exemplo, como "A preencher".
- Observação: horário e local que vieram do show continuam "pendente" até alguém confirmar (no PDF saem com "(a confirmar)"). É o comportamento combinado: obrigatório segue o status escolhido.

## Pendências
1. Seguem abertas as pendências das fases anteriores (porta do banco, contratante ligado ao CRM na Fase 5, dados de teste no djboss-dev).
2. Textos reais dos 3 riders, room list e flight list da equipe fixa (pendencias.md, item 14).

## Fica para outras fases
- Ficha criada a partir do contrato do CRM (Fase 5).
- Envio automático pelo WhatsApp (na v1 o botão só abre a conversa).
- Importação de cartões do Trello (Fase 6).

**Próximo passo:** sua aprovação da Fase 4.
