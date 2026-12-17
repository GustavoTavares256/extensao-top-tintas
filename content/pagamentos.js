/*
 * Descobre a forma de pagamento de cada pedido.
 *
 * O ERP não mostra a forma de pagamento na listagem; ela existe na cobrança do
 * pedido (tabela "Cobrança" da tela Info.) e é exatamente o que o filtro nativo
 * "Forma de Pagamento" usa. A varredura roda uma consulta por forma cadastrada
 * (lista lida do próprio filtro — nada fixo) + uma consulta sem forma, que dá o
 * universo de pedidos dos filtros atuais. Pedidos do universo que não aparecem
 * em nenhuma forma ficam como "sem cobrança".
 */
(() => {
  const Log = globalThis.CodXisLog;
  const Faces = globalThis.CodXisFaces;

  class Cancelado extends Error {}

  async function varrer({ cancelado = () => false, aoProgresso = () => {} } = {}) {
    const formas = Faces.lerFormasDePagamento();
    if (!formas.length) throw new Faces.ErroFaces('Filtro "Forma de Pagamento" não encontrado na tela.');

    const base = Faces.fotografarFiltros();
    const valorAtual = (base.campos.find(([n]) => n === Faces.CAMPO_FORMA) || [])[1] || '';
    const verificar = () => {
      if (cancelado()) throw new Cancelado();
    };

    const formasPorPedido = new Map(); // data-rk -> [rótulos]
    for (let i = 0; i < formas.length; i += 1) {
      verificar();
      const forma = formas[i];
      aoProgresso(i + 1, formas.length + 1, forma.rotulo);
      const chaves = await Faces.consultar(base, forma.valor, cancelado);
      for (const rk of chaves) {
        const lista = formasPorPedido.get(rk) || [];
        if (!lista.includes(forma.rotulo)) lista.push(forma.rotulo);
        formasPorPedido.set(rk, lista);
      }
    }

    verificar();
    aoProgresso(formas.length + 1, formas.length + 1, 'todos os pedidos');
    const universo = new Set(await Faces.consultar(base, valorAtual, cancelado));
    verificar();

    Log.debug(`Varredura: ${formasPorPedido.size} pedido(s) com forma de pagamento, universo ${universo.size}`);
    return { formasPorPedido, universo };
  }

  globalThis.CodXisPagamentos = { varrer, Cancelado };
})();
