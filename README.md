# CodXis Top Tintas

Extensão Chrome/Edge (Manifest V3) que adiciona a coluna **Forma Pagto.** na
listagem de **Pedidos de Venda** do CodXis
(`/sistema/pages/privado/faturamento/pedidoVenda/select`), mostrando com que
meio de pagamento cada pedido foi finalizado (DINHEIRO, PIX, CARTÃO DE CRÉDITO…).
Não altera o sistema: só lê dados e acrescenta a coluna na tela.

## De onde vem a informação (análise)

- A listagem **não** traz a forma de pagamento. Ela fica na **cobrança** do
  pedido — tabela `datatableCobranca` da tela **Info.** (colunas Forma de
  Pagamento | Vencimento | Valor Parcela | Pagamento | Conta). Um pedido pode ter
  mais de uma forma (ex.: DINHEIRO 79,00 + PIX 10,00).
- O filtro nativo **Forma de Pagamento** (`form:tabView:formaPagamento_input`)
  filtra os pedidos por essa cobrança. Os valores possíveis são os do próprio
  filtro (lidos em tempo de execução — nada fixo no código).
- Cada linha da tabela tem `data-rk` = id interno do pedido; é a chave usada
  para ligar a forma de pagamento à linha certa.
- A tabela não é *lazy*: o servidor guarda todos os pedidos da consulta e pagina
  de 100 em 100. O bean é `@ViewScoped`.

## Como funciona

1. Ao carregar a tela (ou ao clicar **Consultar**), a extensão abre em segundo
   plano uma **segunda view** da mesma página (GET) — as consultas são feitas
   nela, então os filtros e a paginação da tela do usuário **não mudam**.
2. Com os filtros atuais da tela, faz 1 consulta por forma de pagamento
   (+ páginas, se houver mais de 100) e 1 consulta sem forma (universo).
   Pausa de 250 ms entre requisições. ~7 s para 13 formas / 111 pedidos.
3. Monta `data-rk → [formas]` e preenche a coluna:
   - **Finalizado** → etiqueta preenchida (ex.: `DINHEIRO`, `PAGAMENTO INSTANTÂNEO (PIX)`).
   - **Em aberto/Cancelado** → etiqueta tracejada (cobrança registrada, ainda não finalizada).
   - **—** → pedido sem forma de pagamento na cobrança.
   - **…** buscando · **?** não localizado (clique Consultar) · **!** erro (detalhe no *title*).
4. Paginação e filtros de coluna reaproveitam o resultado (sem novas consultas).
   Pedidos desconhecidos que surgirem disparam nova varredura (no máx. 1 a cada 5 s).
5. O campo no cabeçalho filtra as linhas da página pela forma digitada
   (sem acento/maiúsculas: `pix`, `cartao`, `dinheiro`).

## Estrutura

```text
extensao-top-tintas/
├── manifest.json        # só na URL de Pedidos de Venda (select)
├── content/
│   ├── observer.js      # MutationObserver com debounce (300 ms)
│   ├── faces.js         # view de fundo + requisições JSF/PrimeFaces (somente leitura)
│   ├── pagamentos.js    # varredura: forma de pagamento por pedido
│   ├── coluna.js        # cabeçalho, células, filtro (sem duplicar)
│   └── content.js       # orquestração (quando varrer, estado, erros)
├── styles/extension.css # prefixo codxis-tt-
└── utils/dom.js         # CodXisLog + utilitários
```

## Instalação

1. `chrome://extensions` (Edge: `edge://extensions`) → **Modo do desenvolvedor**.
2. **Carregar sem compactação** → pasta `extensao-top-tintas`.
3. Abrir CodXis → **Pedidos de Venda**.

Logs detalhados no Console (aba do CodXis, contexto da extensão):
`CodXisTopTintas.setDebug(true)`. Avisos e erros aparecem sempre com o prefixo
`[CodXis Top Tintas]`.

## Ajuste fino (se o CodXis mudar)

- `content/faces.js`: `TABELA_ID`, `CAMPO_FORMA`, `PAUSA_ENTRE_REQUISICOES`;
  o botão **Consultar** é achado pelo texto + AJAX que renderiza a tabela.
- `content/coluna.js`: colunas localizadas por sufixo de id (`:vendedor`,
  `:num`, `:situacaoatual`).

## Limitações

- Usa o filtro do servidor: cada **Consultar** gera ~14 requisições extras em
  segundo plano. Se o servidor responder 401/403, a extensão para e mostra `!`
  até a página ser recarregada (não insiste).
- Pedidos em aberto mostram a cobrança já registrada (tracejada), que pode
  mudar até a finalização.

## Segurança

- Não lê cookies, senhas ou tokens; não envia dados para fora do CodXis.
- Nenhuma permissão extra no manifest; roda só na tela de Pedidos de Venda.
