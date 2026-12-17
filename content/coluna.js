/*
 * Coluna "Forma Pagto." na tabela de Pedidos de Venda, logo após Vendedor.
 *
 * - Colunas do ERP localizadas pelo sufixo do id do <th> (":num", ":vendedor",
 *   ":situacaoatual"), não pela posição.
 * - Cada linha é ligada ao pedido pelo data-rk (id interno do PrimeFaces).
 * - Só altera o DOM quando o conteúdo muda (data-codxis-tt-assinatura), para
 *   não criar laço com o MutationObserver e não duplicar elementos.
 */
(() => {
  const { normalizar } = globalThis.CodXisDom;
  const Faces = globalThis.CodXisFaces;

  const CLASSE_TH = 'codxis-tt-th';
  const CLASSE_TD = 'codxis-tt-td';
  const CLASSE_OCULTA = 'codxis-tt-linha-oculta';
  const ATTR_ASSINATURA = 'data-codxis-tt-assinatura';
  const ROTULO = 'Forma Pagto.';

  function localizar() {
    const tabela = document.getElementById(Faces.TABELA_ID);
    if (!tabela) return null;
    const linhaCabecalho = tabela.querySelector('thead > tr');
    const corpo = document.getElementById(`${Faces.TABELA_ID}_data`);
    if (!linhaCabecalho || !corpo) return null;

    // Índices calculados só com as colunas do ERP (sem a coluna da extensão).
    const ths = [...linhaCabecalho.children].filter((th) => !th.classList.contains(CLASSE_TH));
    const indice = (sufixo) => ths.findIndex((th) => (th.id || '').endsWith(sufixo));
    const idx = { num: indice(':num'), vendedor: indice(':vendedor'), situacao: indice(':situacaoatual') };
    if (idx.vendedor < 0) return null;

    return { tabela, linhaCabecalho, corpo, thVendedor: ths[idx.vendedor], idx };
  }

  function garantirCabecalho(ctx, aoFiltrar) {
    let th = ctx.linhaCabecalho.querySelector(`:scope > th.${CLASSE_TH}`);
    if (th) return th;

    th = document.createElement('th');
    th.className = `ui-state-default ${CLASSE_TH}`;
    th.setAttribute('role', 'columnheader');
    th.setAttribute('scope', 'col');

    const campo = document.createElement('input');
    campo.type = 'text';
    campo.className = 'codxis-tt-filtro';
    // Mesmo visual dos campos das outras colunas, sem a classe que o PrimeFaces
    // usa para ligar o filtro dele (este filtro é só da extensão).
    const modelo = ctx.thVendedor.querySelector('input');
    if (modelo) {
      modelo.classList.forEach((c) => {
        if (c !== 'ui-column-filter') campo.classList.add(c);
      });
    }
    campo.placeholder = ROTULO;
    campo.setAttribute('aria-label', 'Filtrar por forma de pagamento');
    campo.autocomplete = 'off';
    // Sem atributo "name": o campo não é enviado nos formulários do ERP.
    campo.addEventListener('input', () => aoFiltrar(campo.value));
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') e.preventDefault(); // Enter não pode disparar o form do ERP
    });

    th.append(campo);
    ctx.thVendedor.after(th);
    return th;
  }

  function atualizarCabecalho(th, { carregando, mensagem, filtro }) {
    th.classList.toggle('codxis-tt-th--carregando', Boolean(carregando));
    if (th.title !== (mensagem || '')) th.title = mensagem || '';
    const campo = th.querySelector('input');
    if (campo && document.activeElement !== campo && campo.value !== filtro) campo.value = filtro;
  }

  function celulaDa(tr, ctx) {
    let td = tr.querySelector(`:scope > td.${CLASSE_TD}`);
    if (td) return td;
    const tdVendedor = [...tr.children].filter((c) => !c.classList.contains(CLASSE_TD))[ctx.idx.vendedor];
    if (!tdVendedor) return null;
    td = document.createElement('td');
    td.className = CLASSE_TD;
    td.setAttribute('role', 'gridcell');
    tdVendedor.after(td);
    return td;
  }

  function textoSituacao(tr, ctx) {
    if (ctx.idx.situacao < 0) return '';
    const td = [...tr.children].filter((c) => !c.classList.contains(CLASSE_TD))[ctx.idx.situacao];
    if (!td) return '';
    const el = td.querySelector('.texto-personalizado, .badge-personalizado') || td;
    return el.textContent.replace(/\s+/g, ' ').trim();
  }

  function desenhar(td, info) {
    const assinatura = JSON.stringify(info);
    if (td.getAttribute(ATTR_ASSINATURA) === assinatura) return;
    td.setAttribute(ATTR_ASSINATURA, assinatura);
    td.replaceChildren();
    td.title = info.titulo || '';

    if (info.formas && info.formas.length) {
      for (const forma of info.formas) {
        const chip = document.createElement('span');
        chip.className = 'codxis-tt-forma' + (info.prevista ? ' codxis-tt-forma--prevista' : '');
        chip.textContent = forma;
        td.append(chip);
      }
      return;
    }
    const vazio = document.createElement('span');
    vazio.className = `codxis-tt-vazio codxis-tt-vazio--${info.tipo}`;
    vazio.textContent = info.texto;
    td.append(vazio);
  }

  // Decide o que mostrar para um pedido a partir do resultado da varredura.
  function infoDoPedido(rk, situacao, estado) {
    const formas = estado.formasPorPedido.get(rk);
    if (formas && formas.length) {
      const finalizado = /finaliz/.test(normalizar(situacao));
      return {
        formas,
        prevista: !finalizado,
        titulo: finalizado
          ? `Finalizado em: ${formas.join(' + ')}`
          : `Cobrança registrada no pedido (${situacao || 'situação não identificada'}): ${formas.join(' + ')}`
      };
    }
    if (estado.universo.has(rk)) {
      return { tipo: 'sem', texto: '—', titulo: 'Pedido sem forma de pagamento registrada na cobrança.' };
    }
    if (estado.erro) return { tipo: 'erro', texto: '!', titulo: estado.erro };
    if (estado.carregando) return { tipo: 'carregando', texto: '…', titulo: 'Buscando forma de pagamento…' };
    return {
      tipo: 'desconhecido',
      texto: '?',
      titulo: 'Pedido não localizado na última consulta. Clique em Consultar para atualizar.'
    };
  }

  function aplicarFiltro(tr, info, termo) {
    let mostrar = true;
    if (termo) mostrar = Boolean(info.formas && info.formas.some((f) => normalizar(f).includes(termo)));
    if (tr.classList.contains(CLASSE_OCULTA) === mostrar) tr.classList.toggle(CLASSE_OCULTA, !mostrar);
  }

  /** Garante cabeçalho + células e preenche cada linha. Retorna os data-rk visíveis. */
  function renderizar(ctx, estado, aoFiltrar) {
    const th = garantirCabecalho(ctx, aoFiltrar);
    atualizarCabecalho(th, estado);
    const termo = normalizar(estado.filtro);

    // Linha "nenhum registro" ocupa a largura toda: inclui a coluna nova.
    const vazia = ctx.corpo.querySelector(':scope > tr.ui-datatable-empty-message > td[colspan]');
    const totalColunas = String(ctx.linhaCabecalho.children.length);
    if (vazia && vazia.getAttribute('colspan') !== totalColunas) vazia.setAttribute('colspan', totalColunas);

    const chaves = [];
    for (const tr of ctx.corpo.querySelectorAll(':scope > tr[data-rk]')) {
      const rk = tr.getAttribute('data-rk');
      const td = celulaDa(tr, ctx);
      if (!rk || !td) continue;
      chaves.push(rk);
      const info = infoDoPedido(rk, textoSituacao(tr, ctx), estado);
      desenhar(td, info);
      aplicarFiltro(tr, info, termo);
    }
    return chaves;
  }

  globalThis.CodXisColuna = { localizar, renderizar };
})();
