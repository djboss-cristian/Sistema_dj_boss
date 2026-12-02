# Simulador de show

## Entradas
- Rota: origem, destino e, se for dobra, a segunda cidade.
- Carro: consumo em km por litro, preço do combustível e data de referência.
- Pedágios: cadastro manual das praças, salvo como rota reutilizável na v1.
- Transporte: aéreo ou ônibus, por pessoa, com data da cotação.
- Alimentação da equipe: sempre incluída como linha própria. Se o contratante cobrir a alimentação dentro do cachê, a análise marca isso, sem remover a linha.
- Cachê, comissão de 20% e regime tributário (vindos da Configuração).
- Aba Outros: custos avulsos, com nome livre, valor, quantidade de pessoas (opcional) e observação. Podem ser salvos como modelo.

## Fora do cálculo
- Hospedagem: o contratante paga. Não aparece como opção. Os dados do hotel ficam apenas na ficha de produção, como informação.

## Cálculo
- Combustível = distância ida e volta ÷ consumo × preço do litro.
- Pedágios = soma das praças da rota.
- Transporte e alimentação = valor por pessoa × número de pessoas.
- Líquido = cachê − comissão − imposto − custos da viagem − custos variáveis − outros.
- Rateio do custo fixo mensal = custo fixo do mês ÷ número de shows previstos (verdes e amarelos).
- Margem = (líquido − rateio do fixo) ÷ cachê.

## Marcador de viabilidade
- Verde: margem de 60% ou mais. "Vale a pena."
- Amarelo: margem entre 50% e 60%. "Vale com ressalva."
- Vermelho: margem abaixo de 50%. "Não vale a pena."
- Os limites são editáveis na Configuração.

## Saídas
1. Análise interna: custos detalhados, rateio, margem, marcador e veredito. Só para quem tem permissão financeira.
2. Proposta externa: cachê e o que está incluído. Sem custos internos, margem, comissão, rateio ou marcador.

## Checagem mensal
- Painel mostra, para o mês, quanto os shows confirmados cobrem do custo fixo e quanto falta ou sobra.