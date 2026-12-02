# Fase 4: Produção (plano)

Fase 3 aprovada pelo dono em 02/12/2026. Base: producao.md, fases.md, plano-fase-0.md (modelo de dados da Produção), design.md (quadro de cartões no estilo Trello) e seguranca.md.

## Entregas
1. **Ficha do evento** (uma por show, criada na primeira vez que alguém abre). Seções, nesta ordem:
   - **Cabeçalho**: nome do show, data e cidade (vêm do show), logo do dono e nome DJ Boss. Sem logo de agência.
   - **Contatos de produção**: função, nome e telefone com botão WhatsApp. Funções: promoter, produtor geral, camarim, palco, som, iluminação, LED, booker e emergência.
   - **Apresentação**: horário do set, local, endereço com botão Waze, line-up com horários e passagem de som.
   - **Transporte**: tipo (aéreo, ônibus, van ou carro); motorista com nome, contato, veículo, cor e placa; observação de confirmação antecipada.
   - **Hospedagem**: hotel, endereço com Waze, telefone, número da reserva, site, alimentação, horário de chegada e hospedagem da equipe.
   - **Área técnica e camarim**: necessidades, rider técnico e fotos de palco (anexos).
   - **Emergência**: contatos com botão WhatsApp.
   - **Observações e controle**: data da última alteração e quem alterou (automático).
2. **Status por campo**: confirmado, pendente ou não se aplica. Campo novo nasce pendente. Pendentes ficam destacados e a contagem aparece no topo da ficha e na lista de fichas.
3. **Em cada seção**: checklist (marcar feito, com quem e quando), anexos, observações e responsável.
4. **Tela de Produção** em quadro de cartões (estilo Trello): um cartão por show próximo, com a cor do status do show, a contagem de pendências e o progresso do checklist.
5. **Botões**:
   - WhatsApp: `https://wa.me/55DDDNUMERO` (telefone normalizado 55 + DDD + número).
   - Waze: `https://waze.com/ul?q=ENDEREÇO&navigate=yes`.
6. **Duas versões**:
   - **Grupo**: sem cachê, sem dados financeiros, sem valores de pagamento.
   - **Interna**: inclui o cachê, só para quem tem permissão no Financeiro.
7. **Marcar como pronta** gera:
   - **PDF da versão do grupo**, com link para compartilhar no grupo;
   - **.docx editável** da versão interna, só para baixar no sistema (nunca vai para o grupo, por causa dos telefones de terceiros).
   - Cada geração vira uma versão numerada; as anteriores continuam guardadas.
   - Alterar a ficha depois de pronta volta o status para "em edição" e avisa que o PDF do grupo está desatualizado.
8. **Minuta de hotel**: pedido de reserva pronto para copiar e enviar ao hotel: hotel, entrada e saída, quartos (tipo e quantidade) e a equipe hospedada, com o nome para documentos da Configuração.
9. Nada é apagado (itens removidos ficam marcados como removidos). Tudo auditado.

## Quem vê o quê (controlado no servidor)
| Quem | Fichas que vê | Edita | Cachê na ficha |
|---|---|---|---|
| Administrador | todas | sim | sim |
| Quem tem Financeiro | todas | só se tiver Produção (editar) | sim |
| Produção | só dos shows em que foi escalada | sim (Produção editar) | **não** |
| Vendedor | só dos shows que fechou, para consulta (sem o quadro da Produção) | não | não |

## Testes obrigatórios (TDD)
- Versão do grupo nunca contém cachê, valores ou dados financeiros (no dado e no PDF gerado).
- Produção só vê e edita fichas dos shows em que foi escalada; quem não foi escalado recebe "acesso negado".
- Contagem de pendentes; "não se aplica" não conta como pendente.
- Link do WhatsApp com telefone normalizado; link do Waze com endereço codificado.
- .docx só para quem tem permissão; o link do grupo só serve o PDF.
- Alterar ficha pronta volta para "em edição".

## Decisões técnicas (minhas, dá para mudar)
- PDF gerado no servidor a partir dos dados da ficha (biblioteca de PDF em JavaScript, sem navegador). .docx com a biblioteca `docx`.
- Arquivos (rider, fotos de palco, PDFs gerados) no bucket privado do Supabase, como os comprovantes. Fotos chegam reduzidas pelo aparelho; limite de 10 MB por arquivo.
- Telefone gravado normalizado (55 + DDD + número); a tela aceita com ou sem máscara.
- Ficha nasce com todos os campos da especificação como pendentes; o show já fornece nome, data, cidade, horário e casa.

## Decisões do dono (02/12/2026)
1. **Logo**: por enquanto o cabeçalho mostra só o nome DJ Boss. O arquivo do logo entra depois.
2. **Minuta de hotel**: pedido de reserva, com datas, equipe e quartos.
3. **Vendedor**: vê a ficha dos shows que fechou, só para consulta (a partir da página do show). Não vê o menu nem o quadro da Produção.
4. **Link do PDF do grupo**: funciona até 7 dias depois do show. Gerar nova versão troca o link; dá para revogar antes.

## Reorganização pedida pelo dono (02/12/2026)
1. **Ordem** igual à do PDF do grupo: Produção (contatos) → Apresentação → Transporte → Hospedagem → Área técnica e riders → Emergência → Observações e controle.
2. **Status**:
   - um status por seção (confirmado, pendente ou não se aplica);
   - campo preenchido vira "confirmado" sozinho;
   - status por campo só em **horário do set, local e hotel**, que são os únicos obrigatórios;
   - o contador de pendências conta só esses três (e ignora a seção marcada "não se aplica").
3. **Transporte**:
   - seletor **Terrestre** (padrão, uma linha, sem detalhes) ou **Aéreo**; saem Cor e Confirmação antecipada;
   - Aéreo: lista de voos (flight list), com nome, aeroporto de origem, voo, código de embarque e link opcional do cartão de embarque. Entra no **PDF do grupo** (decisão: um PDF só, com a lista de voos de todos);
   - abaixo do aéreo, o bloco "Motorista ou van após o voo": motorista, contato, veículo e placa.
4. **Riders**: três caixas do mesmo tamanho (camarim, técnico e efeitos), com o texto padrão da Configuração, editáveis na ficha e com o botão "Restaurar padrão". Os textos reais virão do dono; até lá, um texto marcado como exemplo.
5. **Configuração**:
   - textos padrão dos três riders;
   - room list (tipo de quarto e quem fica);
   - flight list da equipe fixa (nome e aeroporto de origem).
   - A ficha nasce com essas sugestões e cada show ajusta só o que muda. Hospedagem passa a usar a room list, inclusive na minuta de hotel.
6. **Emergência**: sai do PDF do grupo; fica só no sistema e no .docx interno.

## Fica para outras fases
- Ficha criada a partir do contrato do CRM (Fase 5).
- Envio automático pelo WhatsApp (fase posterior; na v1 o botão só abre a conversa).
- Importação de cartões do Trello (Fase 6).
