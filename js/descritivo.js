/* Texto do relatório descritivo (funções puras): só o que está errado, por local, sem repetir a pergunta. */
(function (raiz) {
  'use strict';

  const GERAL = 'geral';
  const NOME_GERAL = 'Geral / documental';

  const frase = (t) => {
    const s = String(t).trim().replace(/\s+/g, ' ');
    return /[.!?…]$/.test(s) ? s : s + '.';
  };
  const chave = (t) => frase(t).toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[̀-ͯ]/g, '');

  /* Áreas com problema, na ordem da lista de locais; "Geral / documental" no fim.
   * Foto de problema que está em vários locais sai só no primeiro. */
  function areas(checklist, respostas, locais) {
    const porId = new Map();
    const usadas = new Map(); // item -> nome da área onde as fotos saíram
    const falhas = Nota.itensDe(checklist).filter((i) => Nota.temFalha(i, respostas[i.n]))
      .sort((a, b) => (b.rr - a.rr) || a.n - b.n);
    const ordem = [...locais.map((l) => l.id), GERAL];
    for (const id of ordem) {
      for (const item of falhas) {
        const x = respostas[item.n];
        const meus = (x.locais || []).filter((q) => locais.some((l) => l.id === q));
        if (!(meus.length ? meus.includes(id) : id === GERAL)) continue;
        if (!porId.has(id)) porId.set(id, { id, nome: id === GERAL ? NOME_GERAL : locais.find((l) => l.id === id).nome, problemas: [] });
        const area = porId.get(id);
        const texto = frase(((x.obs_local || {})[id] || '').trim() || (x.obs || '').trim() || item.constatacao_modelo);
        let p = area.problemas.find((q) => chave(q.texto) === chave(texto));
        if (!p) { p = { texto, itens: [], rr: false, fotos: [], marcas: {}, fotosEm: '' }; area.problemas.push(p); }
        p.itens.push(item.n);
        p.rr = p.rr || item.rr;
        if (x.fotos && x.fotos.length) {
          if (!usadas.has(item.n)) {
            usadas.set(item.n, area.nome);
            p.fotos.push(...x.fotos);
            Object.assign(p.marcas, x.marcas_fotos || {});
          } else if (usadas.get(item.n) !== area.nome) p.fotosEm = usadas.get(item.n);
        }
      }
    }
    return [...porId.values()];
  }

  /* "texto (item 21, crítico)." conforme as opções. */
  function comMarcas(p, opcoes) {
    const extras = [];
    if (opcoes.numero) extras.push((p.itens.length > 1 ? 'itens ' : 'item ') + [...p.itens].sort((a, b) => a - b).join(', '));
    if (opcoes.critico && p.rr) extras.push('crítico');
    if (p.fotosEm && !p.fotos.length) extras.push('fotos em ' + p.fotosEm);
    return extras.length ? `${p.texto.slice(0, -1)} (${extras.join('; ')})${p.texto.slice(-1)}` : p.texto;
  }

  /* modo 'paragrafo': um texto corrido; 'pontos' e 'lista': uma frase por linha. */
  const textoDaArea = (area, modo, opcoes) => area.problemas.map((p) => comMarcas(p, opcoes)).join(modo === 'paragrafo' ? ' ' : '\n');

  /* Pacote para colar no Claude (modo "texto polido"). */
  function pacote(lista) {
    return 'Para cada área abaixo, redija um parágrafo formal em português, em forma de constatação, juntando os problemas por tema e sem repetir ideias. ' +
      'Não acrescente nada que não esteja escrito. Mantenha a marca "(crítico)" quando houver. Responda com o nome da área e o parágrafo.\n\n' +
      lista.map((a) => `Área: ${a.nome}\n${a.problemas.map((p) => '- ' + comMarcas(p, { critico: true })).join('\n')}`).join('\n\n');
  }

  raiz.Descritivo = { areas, textoDaArea, comMarcas, pacote, GERAL };
})(this);
