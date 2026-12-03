# Fase 5: CRM, contratos e simulador

Plano aprovado em `plano-fase-5.md`, dividido em quatro blocos. O dono valida cada bloco no navegador antes do próximo.

## Bloco A: ficha do cliente, carteira, etiquetas e importação

Situação: **pronto para validação do dono** (02/12/2026).

### O que foi feito

**Ficha do cliente** (CRM › nome do cliente)

- Só o nome é obrigatório. Os outros campos são:
  - tipo (pessoa física ou jurídica), CNPJ, razão social e nome fantasia;
  - endereço, cidade e UF;
  - capacidade, que mostra a faixa: até 300, 300 a 800, 800 a 2.000 ou acima de 2.000;
  - dias de funcionamento e observações.
- "Cadastro X% completo" conta 10 itens e lista o que falta. O CNPJ não conta para pessoa física.
- Contatos:
  - campos: responsável, cargo, WhatsApp, e-mail, Instagram e outros;
  - o botão de WhatsApp abre a conversa direto;
  - um contato removido fica guardado e libera o número.
- O botão "Abrir no Waze" leva ao endereço da casa.
- "Consultar CNPJ na Receita" (BrasilAPI):
  - só o CNPJ sai do sistema;
  - situação cadastral, atividade, data de abertura e razão social são sempre atualizadas;
  - endereço, cidade, UF e nome fantasia só são preenchidos se estiverem vazios.
- O histórico de shows mostra os shows ligados ao cliente e a data do último confirmado. O cachê aparece só para quem tem Financeiro.

**Carteiras**

- O vendedor vê só a própria carteira. O administrador vê todas, com o nome do dono da carteira.
- Cliente repetido, pelo mesmo CNPJ ou pelo mesmo WhatsApp de um contato, fica com quem cadastrou primeiro.
  - Na própria carteira, o aviso é "Já existe um cliente com este CNPJ".
  - Na carteira de outro vendedor, o aviso mostra só o nome do cliente e diz que só o administrador transfere.
- A transferência é feita só pelo administrador, sempre com motivo, e fica registrada na ficha.

**Etiquetas** (CRM › Etiquetas)

- As 20 etiquetas da especificação já vêm cadastradas, em seis grupos: tipo de evento, região, pagamento, origem, temperatura e estágio. O sétimo grupo, "Outras", serve para as etiquetas novas.
- O usuário cria etiquetas novas com grupo e cor.
- As etiquetas são marcadas na ficha e servem de filtro na lista.

**Lista do CRM**

- Busca por nome, nome fantasia ou razão social.
- Filtros: cidade, UF, etiqueta e "só cadastros incompletos".
- Cada cliente mostra a barra de completude e as etiquetas.

**Importação de planilha** (CRM › Importar planilha)

- Aceita .xlsx ou .csv, inclusive o .csv salvo pelo Excel com acentos. A primeira linha precisa ter os nomes das colunas.
- A prévia aponta cada linha como nova, já cadastrada (no sistema inteiro ou repetida na planilha) ou com erro, e não grava nada.
- Na confirmação, só as linhas novas entram, na carteira de quem importou e marcadas como cadastro incompleto. A marca sai quando o cadastro é salvo na ficha.
- O limite é de 2.000 linhas por vez.

**Show ligado ao cliente** (pendência da Fase 3)

- No show, o campo "Contratante (cliente do CRM)" lista os clientes da carteira. O texto livre continua para shows antigos.
- A receita do cachê leva o cliente, também quando ele é escolhido depois. A comissão não leva.
- A página do show mostra o nome do contratante. O link para a ficha só aparece para quem tem o cliente na carteira.

### Banco de dados

- A migração `0010_crm_clientes` foi aplicada no djboss-dev.
- Ela adiciona campos ao cliente e cria as tabelas de contatos e de etiquetas do cliente. As etiquetas ganharam grupo e cor.
- Nada é apagado: cliente e contato têm bloqueio de exclusão, e as tabelas novas têm auditoria e RLS.

### Testes

- **277 testes passando**, dos quais 39 são do CRM novo.
- Os testes do CRM cobrem:
  - carteira isolada e duplicado entre carteiras;
  - transferência só pelo administrador;
  - completude e etiquetas;
  - importação: prévia sem gravar, duplicados e repetir sem duplicar;
  - consulta de CNPJ com resposta simulada (encontrado, não encontrado e falha);
  - leitura de .xlsx e de .csv;
  - bloqueio de exclusão.
- Os testes de eventos ganharam um caso novo: a receita do cachê leva o cliente.
- Também passaram a verificação de tipos e o build de produção.
- No navegador, como "Dono (exemplo)" e só com dados fictícios, foram testados:
  - cadastro e edição da ficha;
  - contato com WhatsApp;
  - etiquetas;
  - show ligado ao cliente;
  - importação de um .csv fictício: 2 importados, 1 repetido pulado e 2 com erro.

### Achados durante o teste

- A BrasilAPI recusava chamadas sem identificação (erro 403). Agora o sistema se identifica com um nome genérico, "DJBossSistema/1.0", sem nenhum dado do dono.
- O CNPJ de exemplo usado nos testes (11.222.333/0001-81) existe de verdade. Por isso ele não foi consultado no app e foi retirado do cliente de exemplo no djboss-dev. Nos testes automáticos ele só é usado com resposta simulada, sem sair do computador.

### Pendências do bloco A

- Item 11 de `pendencias.md`: a importação e a consulta de CNPJ estão prontas, mas nenhum dado real entra até o parecer jurídico.
- Os leads do formulário público (bloco B) vão para a carteira do dono, como registrado no plano.

**Próximo passo:** o dono valida o bloco A no navegador; depois vem o bloco B (funil, holds e entrada de leads).
