# Fase 3: Eventos e agenda (resumo)

Status: **aprovada pelo dono em 02/12/2026** (troca da porta do banco fica para depois). Plano e decisões: `plano-fase-3.md`.

## O que foi feito

### Agenda (Eventos e agenda)
- Visão de **mês** (padrão), **semana** e **dia**. No celular, o mês vira uma lista dos dias com show.
- Filtros por status, cidade e pessoa da equipe.
- Listas no formato `DD/MM - Nome do show`.
- Cores fixas: verde confirmado, amarelo reserva, cinza cancelado (riscado).
- **Dobra**: dois ou mais shows no mesmo dia aparecem como "Dobra", **sem alerta**.
  - Alerta só com sobreposição real de horário ou deslocamento impossível.

### Show
- **Novo show**: nome, data, início e fim, cidade/UF, casa, contratante, cachê, status, prazo da reserva, quem fechou e observações.
- **Página do show**:
  - dados, dobra e alertas;
  - equipe (pessoa do sistema ou nome livre, com função);
  - deslocamentos (tipo, origem, destino, saída e chegada);
  - corrigir dados;
  - cancelar com motivo e reativar.
- Nada é apagado. Tudo é auditado.

### Ligação automática com o financeiro
- Um show **verde** com cachê gera dois lançamentos:
  - a receita **Cachê**;
  - a despesa **Comissão do escritório** (20%).
  - Nos dois: competência é o mês do show e o vencimento é a **quarta do repasse**.
- Mudou o cachê ou a data: os dois lançamentos são atualizados.
- Virou amarelo ou cinza: os dois são cancelados com motivo.
- Depois de repassado, o show não aceita mudar cachê, data ou status sem antes cancelar o repasse.
- Um índice no banco impede gerar o cachê duas vezes.

### Financeiro → Repasses (aba nova)
- Para cada quarta: os shows esperados, com cachê − comissão = esperado.
- Quarta que passou sem repasse fica em vermelho.
- **Registrar repasse**:
  - você marca os shows, o valor recebido, a data e a conta;
  - o cachê e a comissão viram pagos;
  - a diferença aparece em destaque.
- **Cancelar repasse** com motivo: os lançamentos voltam a previstos.

### Margem por show (só para quem tem Financeiro)
- Cálculo: cachê − comissão − custos do show − rateio do custo fixo.
  - O rateio é o custo fixo do mês ÷ shows verdes e amarelos do mês.
  - O custo fixo inclui o imóvel.
- O marcador vem da Configuração: vale a pena, com ressalva ou não vale.
- Se houver despesa fixa sem valor no mês, a tela avisa que o rateio está incompleto.
- **Novo lançamento** ganhou o campo **Show**, para ligar custos ao show. Na página do show há o botão "Lançar custo deste show".

### Painel do dia
- Próximos 7 dias.
- Reservas com prazo vencido ou vencendo (até 3 dias).
- "Repasse de quarta sem correspondência" (quarta passada sem repasse, ou repasse com diferença).

### Quem vê o quê (controlado no servidor)
| Quem | Shows | Cachê | Comissão, repasse e margem |
|---|---|---|---|
| Administrador e quem tem Financeiro | todos | sim | sim |
| Vendedor | os que fechou | sim | não |
| Produção | só os que foi escalada | **não** | não |

- Criar e editar exige Eventos (editar).
- Quem tem Financeiro agora vê a aba Eventos no menu.

### Banco (djboss-dev)
- Migrações 0005 e 0006 aplicadas: 25 tabelas, todas com RLS, e 23 gatilhos de auditoria.
- Evento e repasse não podem ser excluídos (travado no banco).
- Seed fictício de shows: `npm run db:seed` agora roda os três seeds. Os shows têm "(exemplo)" no nome e pode rodar de novo sem duplicar.

## Testes
- `npm test`: **169 de 169 passando** (17 arquivos; 49 novos da Fase 3), incluindo os obrigatórios:
  - comissão de 20% com centavos ímpares;
  - margem e rateio;
  - repasse de quarta: qual quarta, valor esperado, conciliação e alerta;
  - dobra sem alerta, com alerta só em sobreposição ou deslocamento impossível;
  - só verde gera receita (verde → cinza cancela);
  - permissões.
- `npm run typecheck`: sem erros. `npm run build`: concluído.
- **Conferido no navegador** com dados fictícios:
  - agenda;
  - dobra sem alerta;
  - margem (R$ 12.000 − 2.400 − 412,50 = 76,6%);
  - repasse registrado com R$ 0,01 a menos, com a diferença em destaque;
  - repasse cancelado, com a quarta voltando a pendente;
  - novo show pelo formulário: conflito de horário detectado e comissão de R$ 7.000,01 = R$ 1.400,00;
  - cancelamento do show, com o cachê e a comissão cancelados;
  - painel do dia.

## Problemas encontrados
- **O servidor travou de novo** (o mesmo problema da Fase 2):
  - O registro do repasse foi gravado certo; o que travou foi recarregar a tela depois.
  - No banco ficou uma consulta parada "esperando o cliente", sem trava de tabela.
  - O banco é acessado pelo pooler de transação do Supabase (porta 6543).
  - Reiniciei o servidor usando o pooler de **sessão** (porta 5432), só nesta sessão, sem mexer no `.env.local`. Daí em diante, todas as gravações e recargas funcionaram.
  - Ver pendência 1.
- Um show marcado para 01:00 era entendido como antes do show das 23:00 do mesmo dia. Agora início antes das 06:00 conta como madrugada da noite do show (com teste).
- Diagnóstico novo: `npm run atividade -w @djboss/db` mostra as consultas paradas no banco (só leitura).

## Pendências (respostas do dono em 02/12/2026)
1. **Conexão com o banco**: não trocar a porta por enquanto; o dono quer validar a conexão antes. O `.env.local` segue com 6543.
2. **Contratante na receita**: fica para a Fase 5.
3. **Comissão por show**: feito. Campo "Comissão (%)" no show, já preenchido com 20%, editável (ex.: 10%). Só quem tem Financeiro vê e muda. Mudar a comissão atualiza a despesa e o repasse esperado; show já repassado exige cancelar o repasse antes. Sem outra lógica de comissão.
4. **Imposto**: feito como campo configurável. Configuração → "Alíquota de imposto sobre o cachê (%)", em branco por padrão. Em branco, a margem não desconta imposto; preenchida, a margem mostra "Imposto estimado" = cachê × alíquota. O regime tributário não muda nenhum cálculo.
5. **Dados de teste no djboss-dev**: mantidos. Podem ser apagados antes de começar a usar o sistema com dados reais (fase de publicação); eu aviso nessa hora.
6. Seguem abertas as pendências das fases anteriores.

Ajustes conferidos no navegador com o show "Rodeio da Serra (exemplo)": comissão 10% → R$ 1.200,00 e margem 80,6%; alíquota 6% → imposto R$ 720,00. Depois voltei a comissão para 20% e a alíquota para em branco. Testes: 179 de 179; typecheck e build sem erros.

## Fica para outras fases
- Fase 4: ficha de produção, checklists e documentos.
- Fase 5: evento criado pelo CRM, contrato, parcelas a receber e simulador.
- Fase 7: relatórios de shows.

**Próximo passo:** sua aprovação para começar a Fase 4.
