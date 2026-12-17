/*
 * Orquestração: observa a tabela de pedidos, dispara a varredura de formas de
 * pagamento quando a listagem muda e redesenha a coluna.
 *
 * - O resultado fica guardado por sessão (sessionStorage, por empresa): ao
 *   voltar para a tela a coluna aparece na hora, e a varredura só confirma/
 *   completa em segundo plano.
 * - Varre quando a tabela inteira é recriada (carregamento ou Consultar) e
 *   quando aparecem pedidos desconhecidos (com intervalo mínimo).
 * - Paginação e filtros de coluna reaproveitam o resultado.
 */
(() => {
  const Log = globalThis.CodXisLog;
  const Faces = globalThis.CodXisFaces;
  const Pagamentos = globalThis.CodXisPagamentos;
  const Coluna = globalThis.CodXisColuna;
  const Observer = globalThis.CodXisObserver;

  const INTERVALO_MINIMO_AUTO = 5000; // ms entre varreduras disparadas por pedidos novos
  const CHAVE_CACHE = 'codxis-tt:formas:';
  const LIMITE_CACHE = 20000; // pedidos guardados por empresa

  const estado = {
    formasPorPedido: new Map(), // data-rk -> [formas] ([] = pedido conhecido sem forma)
    naoLocalizados: new Set(),
    tabela: null,
    carregando: false,
    erro: '',
    bloqueado: false,
    filtro: '',
    geracao: 0,
    ultimaVarredura: 0
  };

  // ---------- Cache da sessão ----------

  const chaveCache = () => CHAVE_CACHE + Faces.empresaAtual();

  function carregarCache() {
    try {
      const dados = JSON.parse(sessionStorage.getItem(chaveCache()) || '{}');
      estado.formasPorPedido = new Map(Object.entries(dados).filter(([, v]) => Array.isArray(v)));
    } catch {
      estado.formasPorPedido = new Map();
    }
  }

  function salvarCache() {
    try {
      let entradas = [...estado.formasPorPedido];
      if (entradas.length > LIMITE_CACHE) entradas = entradas.slice(-LIMITE_CACHE);
      sessionStorage.setItem(chaveCache(), JSON.stringify(Object.fromEntries(entradas)));
    } catch {
      /* sessionStorage cheio/indisponível: segue só em memória */
    }
  }

  // ---------- Varredura ----------

  function aoFiltrar(valor) {
    estado.filtro = valor;
    atualizar();
  }

  function aplicarResultado({ formasPorPedido, universo }) {
    for (const rk of universo) {
      // Remove e reinsere para manter os mais recentes no fim (limite do cache).
      estado.formasPorPedido.delete(rk);
      estado.formasPorPedido.set(rk, formasPorPedido.get(rk) || []);
    }
    for (const [rk, formas] of formasPorPedido) {
      if (!universo.has(rk)) estado.formasPorPedido.set(rk, formas);
    }
    salvarCache();
  }

  async function varrer(motivo) {
    if (estado.bloqueado) return;
    estado.geracao += 1;
    if (estado.carregando) return; // a varredura em andamento recomeça com a nova geração
    estado.carregando = true;
    Log.debug('Varredura iniciada:', motivo);
    const inicio = performance.now();

    try {
      for (;;) {
        const geracao = estado.geracao;
        const cancelado = () => estado.geracao !== geracao;
        try {
          const resultado = await Pagamentos.varrer({ cancelado });
          if (cancelado()) continue;
          aplicarResultado(resultado);
          estado.naoLocalizados = new Set();
          estado.erro = '';
          Log.debug(`Varredura concluída em ${Math.round(performance.now() - inicio)} ms`);
          break;
        } catch (e) {
          if (e instanceof Pagamentos.Cancelado || cancelado()) continue;
          if (e.status === 403 || e.status === 401) estado.bloqueado = true;
          estado.erro = `Forma de pagamento indisponível: ${e.message}${
            estado.bloqueado ? ' Recarregue a página para tentar novamente.' : ''
          }`;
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
      // Tabela recriada pelo ERP (página carregada ou Consultar): atualiza em
      // segundo plano; o que já está no cache aparece na hora.
      estado.tabela = ctx.tabela;
      estado.naoLocalizados = new Set();
      varrer('tabela renderizada');
      return;
    }

    if (estado.carregando || estado.bloqueado) return;
    const faltando = visiveis.filter((rk) => !estado.formasPorPedido.has(rk) && !estado.naoLocalizados.has(rk));
    if (!faltando.length) return;

    if (Date.now() - estado.ultimaVarredura < INTERVALO_MINIMO_AUTO) {
      // Evita laço: ficam em branco até o próximo Consultar.
      faltando.forEach((rk) => estado.naoLocalizados.add(rk));
      return;
    }
    varrer(`${faltando.length} pedido(s) novo(s) na tela`);
  }

  function iniciar() {
    Log.debug('Extensão iniciada em', location.pathname);
    carregarCache();
    atualizar();
    Observer.start(atualizar);
  }

  globalThis.CodXisTopTintas = { estado, atualizar, setDebug: (v) => Log.setDebug(v) };
  iniciar();
})();
