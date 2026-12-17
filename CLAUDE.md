\# DJ Boss: instruções gerais



Este é o sistema de gestão da operação artística de Christian André (DJ Boss).

É uma só aplicação, responsiva e instalável no celular (PWA).



\## Como começar

1\. Leia este arquivo.

2\. Leia o fases.md para saber em que fase estamos.

3\. Leia apenas os arquivos da fase atual. Os outros só quando forem necessários.

4\. Não leia todos os arquivos de uma vez.



\## Regras que valem sempre

\- Trabalhe sempre em português (Brasil).

\- Datas nas listas e cards: DD/MM - Nome do show.

\- Valores em centavos (inteiros) ou decimal exato. Nunca float.

\- Nunca guardar senhas, chaves de API, tokens ou números de cartão no código ou em arquivos do projeto. Use variáveis de ambiente (.env, fora do código).

\- Nunca usar dados reais no desenvolvimento. Use dados de exemplo.

\- Seguir a ordem das fases. Não pular etapas.

\- Ao terminar cada fase: rodar os testes, resumir o que foi feito, listar pendências e parar para aprovação.

\- Se algo depender de uma decisão do dono, não decidir sozinho: consultar pendencias.md.

\- Regras de negócio que já foram decididas estão na seção "Decisões já tomadas" de fases.md. Não reabrir sem pedido do dono.

\- Nada é apagado de verdade: o que tem valor histórico ou financeiro (lançamentos, eventos, clientes, negociações, contratos, repasses, recibos, comissões, pessoas, usuários, caixas, contas, cartões e a auditoria) só sai pela lixeira, que marca e depois expurga pelo prazo. Lixo residual pode ser apagado: itens já expurgados pela lixeira, dados de teste/seed, o "Zerar dados" da Configuração (admin, com confirmação), arquivos órfãos, importações que falharam por inteiro, logs, execuções de cron antigas, tokens/sessões expirados, inscrições push inválidas e duplicatas exatas criadas por engano (mantendo a sobrevivente). Expurgo sempre com auditoria do que saiu, só por admin ou rotina, e backup antes de expurgos grandes.



\## Arquivos

\- fases.md: objetivo, fases, regras gerais, arquitetura e o que não fazer.

\- financeiro.md: caixas, cartões, lançamentos, despesas, repasses, contas a receber e Open Finance. Também a tela de Configuração.

\- crm.md: ficha do cliente, WhatsApp, etiquetas, funil, busca de dobras e contratos.

\- simulador.md: cálculo de viagem e show, marcador de viabilidade e proposta externa.

\- producao.md: ficha do evento, contatos, Waze, checklists e documento final.

\- eventos.md: agenda, status verde e amarelo e dobras.

\- design.md: visual, cores, facilidade de uso e animações.

\- seguranca.md: login, permissões por módulo, carteiras e regras de segurança.

\- integracoes.md: System One, Open Finance, Trello, WhatsApp e assistente com IA.

\- pendencias.md: decisões que dependem do dono.-



