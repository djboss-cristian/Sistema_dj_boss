# Fase 3: Eventos e agenda (plano)

Fase 2 aprovada pelo dono em 02/12/2026. Base: eventos.md, financeiro.md (repasses e margem), simulador.md (rateio e marcador), seguranca.md, fases.md e plano-fase-0.md.

## Decisões do dono (02/12/2026)
1. **Repasse de quarta:** cada show é repassado na quarta-feira seguinte ao show. Show numa quarta vai para a quarta da semana seguinte.
2. **Valor esperado do repasse:** cachê − 20%. O cachê bruto entra como receita e a comissão de 20% como despesa do show (categoria Comissão do escritório).
3. **Rateio:** custo fixo do mês ÷ shows verdes e amarelos do próprio mês (como no simulador.md).
4. **Imóvel:** entra no custo fixo do rateio (encerra a pendência 1).

## Entregas
1. **Evento (show):** nome, data, horário de início e fim, cidade/UF, casa, contratante (cliente da carteira ou nome livre), cachê, status, prazo da reserva (amarelo), vendedor, observações. Cancelar (cinza) exige motivo. Nada é apagado; tudo auditado.
2. **Status:** verde = confirmado; amarelo = reserva com prazo; cinza = cancelado. **Só o verde conta como confirmado**: só ele gera receita prevista.
3. **Ligação com o financeiro (automática):** evento verde com cachê gera:
   - a receita "Cachê" (competência = mês do show; vencimento = quarta do repasse);
   - a despesa "Comissão do escritório" de 20% (mesmas datas).
   - Mudou cachê ou data: os dois são atualizados enquanto não foram repassados.
   - Virou amarelo ou cinza: os dois são cancelados com motivo.
   - Um índice único impede gerar duas vezes.
4. **Repasse de quarta (Financeiro → Repasses):** para cada quarta, os shows esperados e o valor esperado (cachê − comissão).
   - Registrar o repasse recebido (valor, data, conta): o sistema sugere os shows daquela quarta (e os atrasados), você confirma, e a receita e a comissão viram "pagas". A diferença entre recebido e esperado aparece em destaque.
   - Alerta "repasse de quarta sem correspondência": quarta que já passou com show esperado e sem repasse registrado; ou repasse com diferença.
   - Repasse registrado por engano pode ser cancelado com motivo (os lançamentos voltam a previstos).
5. **Custos do show:** despesas lançadas no financeiro podem ser ligadas ao evento (combustível, pedágio, alimentação...). O formulário de Novo lançamento ganha o campo "Show".
6. **Margem por show** (só quem tem permissão no financeiro):
   - líquido = cachê − comissão − custos do show;
   - rateio = custo fixo do mês ÷ shows verdes e amarelos do mês;
   - margem = (líquido − rateio) ÷ cachê;
   - marcador da Configuração: 60% ou mais "vale a pena", de 50% a 60% "com ressalva", abaixo de 50% "não vale".
   - **Custo fixo** = despesas geradas por despesa fixa (mensal, com prazo, parcelada, balão), com valor, no mês. Inclui o imóvel. As sem valor ficam de fora e o sistema avisa que o rateio está incompleto.
   - Imposto: a v1 não calcula. Se um lançamento de imposto for ligado ao show, ele entra como custo.
7. **Equipe e deslocamentos:**
   - Equipe escalada: usuário do sistema ou nome livre, com função.
   - Deslocamentos: tipo, origem, destino, saída e chegada.
8. **Dobras:** dois ou mais shows (não cinza) no mesmo dia aparecem como "Dobra", **sem alerta**. Alerta só com:
   - sobreposição real de horário;
   - deslocamento impossível: o deslocamento do show seguinte sai antes de o anterior terminar, ou um deslocamento chega depois do início do próprio show.
9. **Agenda visual:** mês (padrão), semana e dia, com filtros por status, cidade e pessoa da equipe. Datas nas listas: `DD/MM - Nome do show`.
10. **Painel do dia:** próximos shows (7 dias), reservas amarelas com prazo vencendo ou vencido, repasses sem correspondência.

## Quem vê o quê (seguranca.md)
| Quem | Shows que vê | Cachê | Comissão, repasse e margem |
|---|---|---|---|
| Administrador | todos | sim | sim |
| Quem tem Financeiro (ver) | todos | sim | sim |
| Vendedor | os que ele fechou | sim | não |
| Produção | só os que foi escalada | **não** | não |

Criar e editar eventos exige Eventos (editar). O controle é feito no servidor.

## Testes obrigatórios (TDD)
- Comissão de 20% (com centavos ímpares).
- Margem e rateio.
- Repasse de quarta: qual quarta, valor esperado, conciliação e alerta.
- Dobra sem alerta; alerta só em sobreposição ou deslocamento impossível.
- Só verde conta como confirmado: amarelo não gera receita; verde → cinza cancela.
- Permissões: produção só vê os seus e sem cachê; vendedor só os seus; sem permissão, nada.

## Decisões tomadas por mim (dá para mudar)
- A comissão (20%) é gravada em cada evento quando ele é criado. Mudar a regra no futuro não altera shows antigos. (Dono, 02/12/2026: campo editável por show, padrão 20%.)
- Horário sem fim informado: o show dura 2 horas para a verificação de sobreposição. Show que termina depois da meia-noite é tratado como do mesmo dia.
- Diferença no repasse: o sistema marca e avisa, mas não cria lançamento de ajuste sozinho; quem ajusta é o financeiro.
- Quem tem Financeiro (ver) vê todos os shows, para conferir repasses. Por isso a aba Eventos aparece no menu dele.
- Show com início antes das 06:00 é a madrugada da noite do show (ex.: dia 12, 01:00 = madrugada do dia 12 para o 13).
- Repasse com diferença fica em destaque por 30 dias depois da quarta.
- Quem não vê todos os shows e cria um show fica como vendedor dele (senão o show some da agenda dessa pessoa).
- Reserva vencendo: prazo vencido ou que vence em até 3 dias.

## Fica para outras fases
- Ficha de produção, checklists e documentos (Fase 4).
- Evento criado pelo CRM, contrato, parcelas a receber e simulador (Fase 5).
- Relatórios de shows (Fase 7).
