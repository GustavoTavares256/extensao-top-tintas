/*
 * Acesso de leitura ao JSF/PrimeFaces da tela Pedidos de Venda.
 *
 * As consultas NÃO usam a view que o usuário está vendo: a extensão abre uma
 * segunda view da mesma página (GET) e envia as pesquisas nela. O bean da tela
 * é @ViewScoped, então filtros e paginação da tela do usuário não mudam
 * (validado: consultar na view de fundo não altera a paginação da view visível).
 */
(() => {
  const Log = globalThis.CodXisLog;
  const { esperar } = globalThis.CodXisDom;

  const FORM_ID = 'form';
  const TABELA_ID = 'form:datatablePedidoVenda';
  const CAMPO_FORMA = 'form:tabView:formaPagamento_input';
  const PAUSA_ENTRE_REQUISICOES = 250; // ms — não sobrecarregar o servidor
  const LIMITE_PAGINAS = 100;

  class ErroFaces extends Error {
    constructor(mensagem, { status = 0, viewInvalida = false } = {}) {
      super(mensagem);
      this.status = status;
      this.viewInvalida = viewInvalida;
    }
  }

  let viewFundo = null; // { viewState, botaoId }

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

  async function abrirViewFundo() {
    const url = location.href.split('#')[0];
    const resposta = await fetch(url, { credentials: 'same-origin' });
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
    viewFundo = { viewState, botaoId: botao.id };
    Log.debug('View de segundo plano aberta');
  }

  function descartarViewFundo() {
    viewFundo = null;
  }

  async function enviar(base, params) {
    await esperar(PAUSA_ENTRE_REQUISICOES);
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

    const vs = [...xml.querySelectorAll('update')].find((u) => /ViewState/.test(u.getAttribute('id') || ''));
    if (vs && viewFundo) viewFundo.viewState = vs.textContent;

    const tabela = [...xml.querySelectorAll('update')].find((u) => u.getAttribute('id') === TABELA_ID);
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

  function paramsConsultar(base, valorForma) {
    const p = new URLSearchParams();
    const pf = base.prefixo;
    p.append(`${pf}.partial.ajax`, 'true');
    p.append(`${pf}.source`, viewFundo.botaoId);
    p.append(`${pf}.partial.execute`, '@all');
    p.append(`${pf}.partial.render`, TABELA_ID);
    p.append(viewFundo.botaoId, viewFundo.botaoId);
    for (const [nome, valor] of base.campos) {
      if (nome === `${pf}.ViewState`) p.append(nome, viewFundo.viewState);
      else if (nome === CAMPO_FORMA) p.append(nome, valorForma);
      else p.append(nome, valor);
    }
    return p;
  }

  function paramsPaginar(base, primeiro, linhas) {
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
      [`${pf}.ViewState`, viewFundo.viewState]
    ]);
  }

  /**
   * Executa "Consultar" na view de fundo com os filtros da fotografia e a forma
   * de pagamento informada ('' = sem filtro de forma), percorrendo todas as
   * páginas. Retorna os ids internos (data-rk) dos pedidos encontrados.
   */
  async function consultar(base, valorForma, cancelado) {
    if (!viewFundo) await abrirViewFundo();

    const html = await enviar(base, paramsConsultar(base, valorForma));
    const chaves = extrairChaves(html);
    const total = numeroDe(html, 'rowCount') ?? chaves.length;
    const porPagina = numeroDe(html, 'rows') || 100;

    let paginas = 0;
    while (chaves.length < total && paginas < LIMITE_PAGINAS) {
      if (cancelado()) return chaves;
      const proxima = extrairChaves(await enviar(base, paramsPaginar(base, chaves.length, porPagina)));
      if (!proxima.length) break;
      chaves.push(...proxima);
      paginas += 1;
    }
    if (chaves.length < total) Log.warn(`Consulta incompleta: ${chaves.length} de ${total} pedido(s).`);
    return chaves;
  }

  globalThis.CodXisFaces = {
    ErroFaces,
    TABELA_ID,
    CAMPO_FORMA,
    lerFormasDePagamento,
    fotografarFiltros,
    consultar,
    descartarViewFundo
  };
})();
