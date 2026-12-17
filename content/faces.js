/*
 * Acesso de leitura ao JSF/PrimeFaces da tela Pedidos de Venda.
 *
 * As consultas NÃO usam a view que o usuário está vendo: a extensão abre
 * views extras da mesma página (GET) e pesquisa nelas. O bean da tela é
 * @ViewScoped, então filtros e paginação da tela do usuário não mudam.
 *
 * Desempenho (medido): abrir uma view ~650 ms / 2 MB; uma consulta ~400 ms.
 * Por isso as views ficam guardadas no sessionStorage e são reaproveitadas
 * (continuam válidas após recarregar a página), e as consultas rodam em
 * paralelo, uma por view.
 */
(() => {
  const Log = globalThis.CodXisLog;

  const FORM_ID = 'form';
  const TABELA_ID = 'form:datatablePedidoVenda';
  const CAMPO_FORMA = 'form:tabView:formaPagamento_input';
  const CAMPO_EMPRESA = 'formTopBar:empresas_input';
  const ROTULO_EMPRESA = 'formTopBar:empresas_label';
  const LIMITE_PAGINAS = 100;
  const CHAVE_VIEWS = 'codxis-tt:views:';

  class ErroFaces extends Error {
    constructor(mensagem, { status = 0, viewInvalida = false } = {}) {
      super(mensagem);
      this.status = status;
      this.viewInvalida = viewInvalida;
    }
  }

  // Identifica a empresa logada (o usuário pode trocar de empresa na barra do topo).
  function empresaAtual() {
    const select = document.getElementById(CAMPO_EMPRESA);
    if (select && select.value) return select.value;
    return (document.getElementById(ROTULO_EMPRESA)?.textContent || '').trim();
  }

  // "jakarta.faces" (Faces 4) ou "javax.faces" (versões antigas).
  function prefixoFaces(raiz = document) {
    const campo = raiz.querySelector('input[name$=".faces.ViewState"]');
    return campo ? campo.name.replace(/\.ViewState$/, '') : 'jakarta.faces';
  }

  // Botão "Consultar" do painel Filtros: o id é gerado (j_idtNNN), então é
  // localizado pelo texto + pelo AJAX que renderiza a tabela de pedidos.
  function acharBotaoConsultar(raiz = document) {
    const candidatos = [...raiz.querySelectorAll('button[id^="form:"], a[id^="form:"]')];
    const renderizaTabela = (b) => (b.getAttribute('onclick') || '').includes(TABELA_ID);
    return (
      candidatos.find((b) => /^consultar$/i.test(b.textContent.trim()) && renderizaTabela(b)) ||
      candidatos.find((b) => /consult|pesquis/i.test(b.textContent) && renderizaTabela(b)) ||
      null
    );
  }

  function lerFormasDePagamento() {
    const select = document.getElementById(CAMPO_FORMA);
    if (!select || !select.options) return [];
    return [...select.options]
      .filter((o) => o.value && !o.hasAttribute('data-noselection-option'))
      .map((o) => ({ valor: o.value, rotulo: o.textContent.replace(/\s+/g, ' ').trim() }))
      .filter((o) => o.rotulo);
  }

  // Fotografia dos filtros atuais da tela (todos os campos do form), usada como
  // base de todas as consultas de uma varredura.
  function fotografarFiltros() {
    const form = document.getElementById(FORM_ID);
    if (!form) throw new ErroFaces('Formulário da tela não encontrado.');
    const campos = [];
    for (const [nome, valor] of new FormData(form)) {
      if (typeof valor === 'string') campos.push([nome, valor]);
    }
    return { acao: form.action, prefixo: prefixoFaces(), campos };
  }

  // ---------- Pool de views de segundo plano ----------

  const chaveViews = () => CHAVE_VIEWS + empresaAtual();

  function lerViewsSalvas() {
    try {
      const salvas = JSON.parse(sessionStorage.getItem(chaveViews()) || '[]');
      return Array.isArray(salvas) ? salvas : [];
    } catch {
      return [];
    }
  }

  function salvarViews(views) {
    try {
      sessionStorage.setItem(chaveViews(), JSON.stringify(views.map((v) => v || null)));
    } catch {
      /* sessionStorage cheio/indisponível: segue sem reaproveitar */
    }
  }

  const pool = { views: lerViewsSalvas(), abrindo: new Map() };

  async function abrirView() {
    const resposta = await fetch(location.href.split('#')[0], { credentials: 'same-origin' });
    if (!resposta.ok) {
      throw new ErroFaces(`Servidor respondeu ${resposta.status} ao abrir a consulta.`, {
        status: resposta.status
      });
    }
    const doc = new DOMParser().parseFromString(await resposta.text(), 'text/html');
    const prefixo = prefixoFaces(doc);
    const viewState = doc.querySelector(`input[name="${prefixo}.ViewState"]`)?.value;
    const botao = acharBotaoConsultar(doc);
    if (!viewState || !botao || !doc.getElementById(TABELA_ID)) {
      throw new ErroFaces('Não foi possível abrir a consulta em segundo plano (sessão expirada?).');
    }
    return { viewState, botaoId: botao.id };
  }

  /** View do slot i (reaproveitada ou aberta agora). */
  async function obterView(i) {
    if (pool.views[i]) return pool.views[i];
    if (!pool.abrindo.has(i)) {
      pool.abrindo.set(
        i,
        abrirView()
          .then((view) => {
            pool.views[i] = view;
            salvarViews(pool.views);
            return view;
          })
          .finally(() => pool.abrindo.delete(i))
      );
    }
    return pool.abrindo.get(i);
  }

  function descartarView(i) {
    pool.views[i] = null;
    salvarViews(pool.views);
  }

  // ---------- Requisições ----------

  async function enviar(base, view, params) {
    const resposta = await fetch(base.acao, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'Faces-Request': 'partial/ajax',
        'X-Requested-With': 'XMLHttpRequest'
      },
      body: params.toString()
    });
    if (!resposta.ok) {
      throw new ErroFaces(`Servidor respondeu ${resposta.status}.`, { status: resposta.status });
    }

    const xml = new DOMParser().parseFromString(await resposta.text(), 'text/xml');
    if (xml.querySelector('parsererror')) throw new ErroFaces('Resposta inválida do servidor.', { viewInvalida: true });
    if (xml.querySelector('error, redirect')) throw new ErroFaces('Consulta expirada no servidor.', { viewInvalida: true });

    const atualizacoes = [...xml.querySelectorAll('update')];
    const vs = atualizacoes.find((u) => /ViewState/.test(u.getAttribute('id') || ''));
    if (vs) view.viewState = vs.textContent;

    const tabela = atualizacoes.find((u) => u.getAttribute('id') === TABELA_ID);
    if (!tabela) throw new ErroFaces('Resposta sem a tabela de pedidos.', { viewInvalida: true });
    return tabela.textContent;
  }

  // Lê, do HTML devolvido pelo servidor, o id interno (data-rk) de cada pedido.
  function extrairChaves(html) {
    const t = document.createElement('template');
    t.innerHTML = html;
    return [...t.content.querySelectorAll('tr[data-rk]')].map((tr) => tr.getAttribute('data-rk'));
  }

  const numeroDe = (html, campo) => {
    const m = html.match(new RegExp(`${campo}\\s*:\\s*(\\d+)`));
    return m ? Number(m[1]) : null;
  };

  function paramsConsultar(base, view, valorForma) {
    const p = new URLSearchParams();
    const pf = base.prefixo;
    p.append(`${pf}.partial.ajax`, 'true');
    p.append(`${pf}.source`, view.botaoId);
    p.append(`${pf}.partial.execute`, '@all');
    p.append(`${pf}.partial.render`, TABELA_ID);
    p.append(view.botaoId, view.botaoId);
    for (const [nome, valor] of base.campos) {
      if (nome === `${pf}.ViewState`) p.append(nome, view.viewState);
      else if (nome === CAMPO_FORMA) p.append(nome, valorForma);
      else p.append(nome, valor);
    }
    return p;
  }

  function paramsPaginar(base, view, primeiro, linhas) {
    const pf = base.prefixo;
    return new URLSearchParams([
      [`${pf}.partial.ajax`, 'true'],
      [`${pf}.source`, TABELA_ID],
      [`${pf}.partial.execute`, TABELA_ID],
      [`${pf}.partial.render`, TABELA_ID],
      [`${TABELA_ID}_pagination`, 'true'],
      [`${TABELA_ID}_first`, String(primeiro)],
      [`${TABELA_ID}_rows`, String(linhas)],
      [`${TABELA_ID}_skipChildren`, 'true'],
      [`${TABELA_ID}_encodeFeature`, 'true'],
      [`${TABELA_ID}_selection`, ''],
      [`${pf}.ViewState`, view.viewState]
    ]);
  }

  async function consultarNaView(base, view, valorForma, cancelado) {
    const html = await enviar(base, view, paramsConsultar(base, view, valorForma));
    const chaves = extrairChaves(html);
    const total = numeroDe(html, 'rowCount') ?? chaves.length;
    const porPagina = numeroDe(html, 'rows') || 100;

    let paginas = 0;
    while (chaves.length < total && paginas < LIMITE_PAGINAS) {
      if (cancelado()) return chaves;
      const proxima = extrairChaves(await enviar(base, view, paramsPaginar(base, view, chaves.length, porPagina)));
      if (!proxima.length) break;
      chaves.push(...proxima);
      paginas += 1;
    }
    if (chaves.length < total) Log.warn(`Consulta incompleta: ${chaves.length} de ${total} pedido(s).`);
    return chaves;
  }

  /**
   * Executa "Consultar" na view do slot informado, com os filtros da fotografia
   * e a forma de pagamento ('' = sem filtro de forma), percorrendo todas as
   * páginas. Se a view tiver expirado, abre outra e tenta uma vez mais.
   * Retorna os ids internos (data-rk) dos pedidos encontrados.
   */
  async function consultar(base, slot, valorForma, cancelado) {
    try {
      return await consultarNaView(base, await obterView(slot), valorForma, cancelado);
    } catch (e) {
      if (!e.viewInvalida) throw e;
      descartarView(slot);
      return consultarNaView(base, await obterView(slot), valorForma, cancelado);
    }
  }

  globalThis.CodXisFaces = {
    ErroFaces,
    TABELA_ID,
    CAMPO_FORMA,
    empresaAtual,
    lerFormasDePagamento,
    fotografarFiltros,
    consultar
  };
})();
