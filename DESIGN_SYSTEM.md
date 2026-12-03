# DJ Boss: sistema de design

O visual é claro, limpo e translúcido. Superfícies leves, leitura com alto contraste, botões em pílula e um único destaque índigo. Todas as regras de negócio, rotas e funcionalidades ficam iguais. Este documento só trata da aparência.

Tudo sai de variáveis CSS em `apps/web/src/app/globals.css`, que o Tailwind 4 transforma em classes (`bg-acento`, `text-texto-suave` etc.). Uma tela nunca usa cor solta em hex: sempre um token.

## Cor

| Token | Claro | Escuro | Papel |
|---|---|---|---|
| `fundo` | `#F3F4F8` | `#101218` | página, gelo frio |
| `superficie` | `#FFFFFF` | `#191C24` | cards de dados e tabelas, sempre sólidos |
| `superficie-2` | `#EDEFF5` | `#222631` | hover, linhas alternadas, chips |
| `texto` | `#151722` | `#ECEEF4` | leitura |
| `texto-suave` | `#596074` | `#A3A9BA` | apoio (mínimo 4.5:1 sobre a superfície) |
| `borda` | `#E1E4EC` | `#2C303C` | linhas finas de 1px |
| `acento` | `#4B4ED6` | `#8E91F6` | botão principal, item ativo, links |
| `acento-forte` | `#3B3DB5` | `#A9ABF8` | hover e pressionado |
| `acento-suave` | `#ECECFC` | `#262A4A` | fundo do item ativo e do chip selecionado |
| `sobre-acento` | `#FFFFFF` | `#101218` | texto sobre o acento |
| `destaque` | `#7C5CE0` | `#B39DF5` | conquistas e metas, nunca status |

**Status: fixos e reservados.** Status sempre vem com rótulo ou ícone, nunca só com cor.
- Verde é confirmado e pago.
- Amarelo é reserva com prazo e "a vencer".
- Vermelho é pendência e atrasada.
- Cinza é cancelado.

**Gráficos:** entrada e saída. A paleta é conferida no validador de daltonismo e contraste nos dois temas.

**Nomes antigos.** `couro`, `couro-forte`, `sobre-couro`, `pasto` e `dourado` continuam funcionando como apelidos dos tokens novos (`couro` = `acento`, `pasto` = verde de status, `dourado` = `destaque`). Isso deixa as telas ainda não revisadas seguirem o visual novo. Em código novo, use os nomes novos.

## Tipografia
- Uma única família: **Geist**. Os números são sempre tabulares (`tabular-nums` no corpo), para alinhar colunas de valores.
- Títulos com peso 600 e tracking -0.02em. Texto com peso 400; rótulos com 500 ou 600.
- Escala, em px:
  - 13 para notas;
  - 15 para apoio e tabelas densas;
  - 17 para a base;
  - 20 para títulos de card;
  - 24 para títulos de seção;
  - 32 para títulos de página e saldos em destaque.
- Sentence case sempre. Sem rótulos em caixa alta e sem sobretítulo decorativo acima de títulos.

## Raio
| Elemento | Raio |
|---|---|
| Botões, chips, abas, seletor PJ/PF | pílula (`rounded-full`) |
| Campos de formulário | 12px |
| Cards de dados (`.painel`) | 20px |
| Modais, gavetas, card do login | 28px |

## Vidro (frosted glass)
Ele é seletivo, porque o vidro serve à navegação e às camadas, não aos dados.

| Onde | Classe |
|---|---|
| Card do login | `vidro` |
| Lateral e barra do menu | `vidro` |
| Sub-navegação fixa (Financeiro, Relatórios) | `vidro` |
| Modais (`<dialog>`) e o fundo atrás deles | automático, no estilo global |
| Gavetas laterais | `vidro` |

**Receita do `vidro`:**
- tema claro: branco a 72%, `blur(20px)`, `saturate(160%)`, borda branca a 60% e sombra longa e suave;
- tema escuro: superfície a 70%;
- sem suporte a `backdrop-filter`: superfície sólida.

**Nunca em vidro:** cards de saldo, tabelas, listas de lançamentos, cartões do funil e calendário. Esses ficam brancos e sólidos.

O brilho de fundo são dois brilhos radiais pastel, índigo e lilás, a no máximo 18%. Aparece só atrás do login e, bem leve, atrás do menu. Não existe tela roxa escura.

## Componentes base (`globals.css`)
- `.botao-principal`: pílula índigo, texto branco, altura mínima de 48px para o toque.
- `.botao-secundario`: pílula branca com borda fina.
- `.botao-perigo`: pílula com contorno vermelho.
- `.campo`, `.rotulo`, `.ajuda`: formulário.
- `.painel`: card de dados sólido, com raio de 20px e sombra mínima.
- `.chip`: rótulo curto em pílula. `.chip-ativo` é a versão selecionada.
- `.segmento`: controle segmentado. Use para PJ/PF e para trocar a vista (Mês, Semana, Dia).

## Movimento
- **Hover, foco e abas:** 150ms. **Modal e gaveta:** 200ms. Nada passa de 250ms.
- **Curva:** `cubic-bezier(.2,.8,.2,1)`.
- **Modal:** entra com fade e escala de 0.98 para 1.
- **Cartão do funil:** ao arrastar, ganha elevação e a coluna de destino fica realçada.
- **Foco:** anel de 3px no índigo a 45%, com afastamento de 2px. Sempre visível no teclado.
- **Reduzir movimento:** com `prefers-reduced-motion`, todas as animações caem para zero.

## Por módulo

**Financeiro, inspirado no Organizze**
- PJ e PF em controle segmentado no topo, nunca misturados.
- Cards grandes de saldo e caixa com número tabular. "R$ ••••" quando oculto, no mesmo tamanho do valor, para o layout não pular.
- "Atrasadas e a vencer": chip vermelho ou amarelo com rótulo, descrição e valor alinhado à direita.

**CRM e Funil, inspirado no Pipedrive**
- Coluna com faixa de 3px na cor da etapa, nome, quantidade e soma dos valores.
- Cartão com título, cliente, valor em destaque, data, responsável e o selo "parado há N dias".
- Para mudar de etapa: "Mover para" ou arrastar.

**Painel do dia, Agenda e Produção**
- Alertas em cards com ícone e rótulo de status.
- No calendário, no máximo 2 eventos por dia visíveis, mais "+N".
- Conflito, dobra e reserva sempre com rótulo.
- Estados vazios convidam à ação ("Nenhum show nesta semana. Novo show"). O carregamento usa skeleton com os mesmos raios.
