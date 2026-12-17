/*
 * Orquestração: observa a tabela de pedidos, dispara a varredura de formas de
 * pagamento quando a listagem muda e redesenha a coluna.
 *
 * Quando varrer:
 *  - a tabela inteira foi recriada (carregamento da página ou botão Consultar);
 *  - aparecem pedidos que a última varredura não conhecia (ex.: filtro de
 *    coluna limpo), com intervalo mínimo entre varreduras automáticas.
 * A paginação reaproveita o resultado: a varredura já cobre todas as páginas.
 */
(() => {
  const Log = globalThis.CodXisLog;
  const Faces = globalThis.CodXisFaces;
  const Pagamentos = globalThis.CodXisPagamentos;
  const Coluna = globalThis.CodXisColuna;
  const Observer = globalThis.CodXisObserver;

  const INTERVALO_MINIMO_AUTO = 5000; // ms entre varreduras disparadas por pedidos novos

  const estado = {
    formasPorPedido: new Map(),
    universo: new Set(),
    naoLocalizados: new Set(),
    tabela: null,
    carregando: false,
    mensagem: '',
    erro: '',
    bloqueado: false,
    filtro: '',
    geracao: 0,
    ultimaVarredura: 0
  };

  function aoFiltrar(valor) {
    estado.filtro = valor;
    atualizar();
  }

  async function varrer(motivo) {
    if (estado.bloqueado) return;
    estado.geracao += 1;
    if (estado.carregando) return; // a varredura em andamento recomeça com a nova geração
    estado.carregando = true;
    estado.erro = '';
    Log.debug('Varredura iniciada:', motivo);

    let tentouNovaView = false;
    try {
      for (;;) {
        const geracao = estado.geracao;
        const cancelado = () => estado.geracao !== geracao;
        try {
          estado.mensagem = 'Buscando formas de pagamento…';
          atualizar();
          const resultado = await Pagamentos.varrer({
            cancelado,
            aoProgresso: (atual, total) => {
              estado.mensagem = `Buscando formas de pagamento… ${atual}/${total}`;
              atualizar();
            }
          });
          if (cancelado()) continue;
          estado.formasPorPedido = resultado.formasPorPedido;
          estado.universo = resultado.universo;
          estado.naoLocalizados = new Set();
          estado.mensagem = '';
          break;
        } catch (e) {
          if (e instanceof Pagamentos.Cancelado || cancelado()) continue;
          if (e.viewInvalida && !tentouNovaView) {
            // View de fundo expirou: abre outra uma única vez e tenta de novo.
            tentouNovaView = true;
            Faces.descartarViewFundo();
            continue;
          }
          if (e.status === 403 || e.status === 401) estado.bloqueado = true;
          estado.erro = `Forma de pagamento indisponível: ${e.message}${
            estado.bloqueado ? ' Recarregue a página para tentar novamente.' : ''
          }`;
          estado.mensagem = estado.erro;
          Log.warn(estado.erro);
          break;
        }
      }
    } finally {
      estado.carregando = false;
      estado.ultimaVarredura = Date.now();
      atualizar();
    }
  }

  function atualizar() {
    const ctx = Coluna.localizar();
    if (!ctx) return;

    const visiveis = Coluna.renderizar(ctx, estado, aoFiltrar);

    if (ctx.tabela !== estado.tabela) {
      // Tabela recriada pelo ERP (página carregada ou Consultar).
      estado.tabela = ctx.tabela;
      estado.naoLocalizados = new Set();
      varrer('tabela renderizada');
      return;
    }

    if (estado.carregando || estado.bloqueado) return;
    const faltando = visiveis.filter((rk) => !estado.universo.has(rk) && !estado.naoLocalizados.has(rk));
    if (!faltando.length) return;

    if (Date.now() - estado.ultimaVarredura < INTERVALO_MINIMO_AUTO) {
      // Evita laço: marca como não localizados; serão tentados no próximo Consultar.
      faltando.forEach((rk) => estado.naoLocalizados.add(rk));
      return;
    }
    varrer(`${faltando.length} pedido(s) novo(s) na tela`);
  }

  function iniciar() {
    Log.debug('Extensão iniciada em', location.pathname);
    atualizar();
    Observer.start(atualizar);
  }

  globalThis.CodXisTopTintas = { estado, atualizar, setDebug: (v) => Log.setDebug(v) };
  iniciar();
})();
