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

1. As consultas rodam em **views extras** da mesma página, abertas em segundo
   plano (GET). Os filtros e a paginação da tela do usuário **não mudam**.
   As views ficam guardadas no `sessionStorage` (por empresa) e são
   reaproveitadas: continuam válidas depois de recarregar a página.
2. Com os filtros atuais da tela, faz 1 consulta sem forma (universo) + 1 por
   forma de pagamento, **4 em paralelo** (uma por view).
3. Monta `data-rk → [formas]`, guarda no `sessionStorage` (por empresa) e
   preenche a coluna em **texto simples**, com as classes e a largura da
   coluna Vendedor (visual do próprio ERP). Mais de uma forma = uma por linha.
   Pedido sem forma de pagamento = célula em branco (como a coluna Validade).
4. Paginação e filtros de coluna reaproveitam o resultado (sem novas consultas).
   Pedidos desconhecidos que surgirem disparam nova varredura (no máx. 1 a cada 5 s).
5. O campo no cabeçalho filtra as linhas da página pela forma digitada
   (sem acento/maiúsculas: `pix`, `cartao`, `dinheiro`).

### Tempos medidos (111 pedidos, 13 formas)

| Situação | Tempo |
|---|---|
| Voltar à tela / recarregar (cache da sessão) | coluna preenchida em ~6 ms; confirmação em ~1 s |
| Clicar em Consultar | ~1 s |
| Primeira vez na sessão (abre as 4 views) | ~3 s |

## Estrutura

```text
extensao-top-tintas/
├── manifest.json        # só na URL de Pedidos de Venda (select)
├── content/
│   ├── observer.js      # MutationObserver com debounce (300 ms)
│   ├── faces.js         # pool de views de fundo + requisições JSF (somente leitura)
│   ├── pagamentos.js    # varredura paralela: forma de pagamento por pedido
│   ├── coluna.js        # cabeçalho, células, filtro (sem duplicar)
│   └── content.js       # orquestração (cache da sessão, quando varrer, erros)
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

- `content/faces.js`: `TABELA_ID`, `CAMPO_FORMA`, `CAMPO_EMPRESA`;
  o botão **Consultar** é achado pelo texto + AJAX que renderiza a tabela.
- `content/pagamentos.js`: `PARALELO` (consultas simultâneas, padrão 4).
- `content/coluna.js`: coluna localizada pelo sufixo de id `:vendedor`.

## Limitações

- Usa o filtro do servidor: cada **Consultar** gera ~14 requisições extras em
  segundo plano (4 por vez). Se o servidor responder 401/403, a extensão para
  (detalhe no *title* do cabeçalho e no Console) até a página ser recarregada.
- Pedidos em aberto mostram a cobrança já registrada, que pode mudar até a
  finalização (a coluna Situação ao lado indica o estado).

## Segurança

- Não lê cookies, senhas ou tokens; não envia dados para fora do CodXis.
- Nenhuma permissão extra no manifest; roda só na tela de Pedidos de Venda.
