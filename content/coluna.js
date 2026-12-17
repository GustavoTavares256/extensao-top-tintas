/*
 * Coluna "Forma Pagto." na tabela de Pedidos de Venda, logo após Vendedor.
 *
 * Visual nativo: o <th> e os <td> copiam classes/largura da coluna Vendedor e
 * o conteúdo é texto simples, como nas demais colunas. Sem informação, a
 * célula fica em branco (mesmo comportamento da coluna Validade).
 *
 * - Colunas do ERP localizadas pelo sufixo do id do <th> (":vendedor"), não
 *   pela posição.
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
  // Classes do PrimeFaces que ligam ordenação/filtro do próprio ERP: não copiar.
  const CLASSES_PF_FUNCIONAIS = ['ui-sortable-column', 'ui-filter-column', 'ui-state-active', 'ui-column-filter'];

  const ehDaExtensao = (el) => el.classList.contains(CLASSE_TH) || el.classList.contains(CLASSE_TD);

  function localizar() {
    const tabela = document.getElementById(Faces.TABELA_ID);
    if (!tabela) return null;
    const linhaCabecalho = tabela.querySelector('thead > tr');
    const corpo = document.getElementById(`${Faces.TABELA_ID}_data`);
    if (!linhaCabecalho || !corpo) return null;

    // Índice calculado só com as colunas do ERP (sem a coluna da extensão).
    const ths = [...linhaCabecalho.children].filter((th) => !ehDaExtensao(th));
    const idxVendedor = ths.findIndex((th) => (th.id || '').endsWith(':vendedor'));
    if (idxVendedor < 0) return null;

    return { tabela, linhaCabecalho, corpo, thVendedor: ths[idxVendedor], idxVendedor };
  }

  function copiarClasses(origem, destino) {
    origem.classList.forEach((c) => {
      if (!CLASSES_PF_FUNCIONAIS.includes(c)) destino.classList.add(c);
    });
  }

  function garantirCabecalho(ctx, aoFiltrar) {
    let th = ctx.linhaCabecalho.querySelector(`:scope > th.${CLASSE_TH}`);
    if (th) return th;

    th = document.createElement('th');
    copiarClasses(ctx.thVendedor, th);
    th.classList.add(CLASSE_TH);
    th.setAttribute('role', 'columnheader');
    th.setAttribute('scope', 'col');
    const largura = ctx.thVendedor.style.width;
    if (largura) th.style.width = largura;

    const campo = document.createElement('input');
    campo.type = 'text';
    const modelo = ctx.thVendedor.querySelector('input');
    if (modelo) copiarClasses(modelo, campo);
    campo.classList.add('codxis-tt-filtro');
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

  function atualizarCabecalho(th, { filtro, erro }) {
    if (th.title !== (erro || '')) th.title = erro || '';
    const campo = th.querySelector('input');
    if (campo && document.activeElement !== campo && campo.value !== filtro) campo.value = filtro;
  }

  function celulaDa(tr, ctx) {
    let td = tr.querySelector(`:scope > td.${CLASSE_TD}`);
    if (td) return td;
    const tdVendedor = [...tr.children].filter((c) => !ehDaExtensao(c))[ctx.idxVendedor];
    if (!tdVendedor) return null;
    td = document.createElement('td');
    copiarClasses(tdVendedor, td);
    td.classList.add(CLASSE_TD);
    td.setAttribute('role', 'gridcell');
    tdVendedor.after(td);
    return td;
  }

  function desenhar(td, formas) {
    const assinatura = formas.join('|');
    if (td.getAttribute(ATTR_ASSINATURA) === assinatura) return;
    td.setAttribute(ATTR_ASSINATURA, assinatura);
    // Texto simples, uma forma por linha (como o ERP mostra Data/Hora).
    const partes = [];
    formas.forEach((f, i) => {
      if (i) partes.push(document.createElement('br'));
      partes.push(document.createTextNode(f));
    });
    td.replaceChildren(...partes);
  }

  function aplicarFiltro(tr, formas, termo) {
    const mostrar = !termo || formas.some((f) => normalizar(f).includes(termo));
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
      const formas = estado.formasPorPedido.get(rk) || [];
      desenhar(td, formas);
      aplicarFiltro(tr, formas, termo);
    }
    return chaves;
  }

  globalThis.CodXisColuna = { localizar, renderizar };
})();
