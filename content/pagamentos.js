/*
 * Descobre a forma de pagamento de cada pedido.
 *
 * O ERP não mostra a forma de pagamento na listagem; ela existe na cobrança do
 * pedido (tabela "Cobrança" da tela Info.) e é exatamente o que o filtro nativo
 * "Forma de Pagamento" usa. A varredura roda uma consulta por forma cadastrada
 * (lista lida do próprio filtro — nada fixo) + uma consulta sem forma, que dá o
 * universo de pedidos dos filtros atuais. Pedidos do universo que não aparecem
 * em nenhuma forma ficam sem forma de pagamento.
 *
 * As consultas rodam em paralelo (PARALELO views, uma consulta por view por vez).
 */
(() => {
  const Faces = globalThis.CodXisFaces;

  const PARALELO = 4;

  class Cancelado extends Error {}

  async function varrer({ cancelado = () => false } = {}) {
    const formas = Faces.lerFormasDePagamento();
    if (!formas.length) throw new Faces.ErroFaces('Filtro "Forma de Pagamento" não encontrado na tela.');

    const base = Faces.fotografarFiltros();
    const valorAtual = (base.campos.find(([n]) => n === Faces.CAMPO_FORMA) || [])[1] || '';

    // Tarefas: universo primeiro (define quem existe), depois cada forma.
    const tarefas = [{ universo: true, valor: valorAtual }, ...formas.map((f) => ({ ...f }))];
    const formasPorPedido = new Map(); // data-rk -> [rótulos]
    let universo = new Set();

    let falhou = false; // se um trabalhador falhar, os outros param
    const trabalhador = async (slot) => {
      while (tarefas.length && !falhou) {
        if (cancelado()) throw new Cancelado();
        const tarefa = tarefas.shift();
        let chaves;
        try {
          chaves = await Faces.consultar(base, slot, tarefa.valor, cancelado);
        } catch (e) {
          falhou = true;
          throw e;
        }
        if (tarefa.universo) {
          universo = new Set(chaves);
          continue;
        }
        for (const rk of chaves) {
          const lista = formasPorPedido.get(rk) || [];
          if (!lista.includes(tarefa.rotulo)) lista.push(tarefa.rotulo);
          formasPorPedido.set(rk, lista);
        }
      }
    };

    await Promise.all(Array.from({ length: Math.min(PARALELO, tarefas.length) }, (_, i) => trabalhador(i)));
    if (cancelado()) throw new Cancelado();

    // Mantém a ordem das formas igual à do filtro do ERP.
    const ordem = new Map(formas.map((f, i) => [f.rotulo, i]));
    for (const lista of formasPorPedido.values()) lista.sort((a, b) => ordem.get(a) - ordem.get(b));

    return { formasPorPedido, universo };
  }

  globalThis.CodXisPagamentos = { varrer, Cancelado };
})();
