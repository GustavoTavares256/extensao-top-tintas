(() => {
  const PREFIXO = '[CodXis Top Tintas]';
  const estado = { debug: false };

  // Minúsculas, sem acento e com espaços simples — para comparar textos do ERP.
  const normalizar = (texto) =>
    String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  globalThis.CodXisLog = {
    setDebug(ativo) {
      estado.debug = Boolean(ativo);
    },
    debug(...args) {
      if (estado.debug) console.log(PREFIXO, ...args);
    },
    info(...args) {
      if (estado.debug) console.log(PREFIXO, ...args);
    },
    warn(...args) {
      console.warn(PREFIXO, ...args);
    },
    error(...args) {
      console.error(PREFIXO, ...args);
    }
  };

  globalThis.CodXisDom = { normalizar, esperar };
})();
