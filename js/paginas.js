/* Monta páginas A4 na tela: acrescenta blocos e passa para a página seguinte quando não cabe. */
(function (raiz) {
  'use strict';
  const { h } = U;

  /* Divide um texto longo em pedaços (no fim de frase ou em espaço), para caber nas páginas. */
  function pedacos(texto, max = 900) {
    const partes = [];
    for (let linha of String(texto).split('\n')) {
      while (linha.length > max) {
        let corte = linha.lastIndexOf('. ', max) + 1;
        if (corte < max / 2) corte = linha.lastIndexOf(' ', max);
        if (corte <= 0) corte = max;
        partes.push(linha.slice(0, corte).trim());
        linha = linha.slice(corte).trim();
      }
      if (linha) partes.push(linha);
    }
    return partes;
  }

  /* destino precisa estar no documento (mesmo fora da vista) para medir as alturas. */
  function criar(destino, cabecalho) {
    let caixa;
    const todas = () => [...destino.querySelectorAll('.rel-pag')];
    function nova() {
      caixa = h('div', { class: 'rel-conteudo' });
      destino.append(h('section', { class: 'rel-pag' },
        h('header', { class: 'rel-cab' }, h('div', { class: 'rel-cab-e' }, cabecalho),
          h('div', { class: 'rel-cab-d' }, 'Página ', h('span', { class: 'pg' }), ' de ', h('span', { class: 'tot' }))),
        caixa));
    }
    const sobrou = () => caixa.scrollHeight <= caixa.clientHeight + 1;
    function add(...nos) {
      const bloco = h('div', { class: 'rel-unid' }, ...nos);
      caixa.append(bloco);
      if (!sobrou() && caixa.children.length > 1) {
        bloco.remove();
        nova();
        caixa.append(bloco);
        return true; // foi para uma página nova
      }
      return false;
    }
    /* Põe um título no alto do bloco que acabou de abrir uma página. */
    const continuacao = (no) => caixa.lastElementChild.prepend(no);
    /* Tabela que continua nas páginas seguintes, repetindo o cabeçalho. linhas = elementos <tr>. */
    function tabela(classe, linhaCab, linhas, titulo) {
      let corpo;
      const abrir = (comTitulo) => {
        corpo = h('tbody');
        const bloco = h('div', { class: 'rel-unid' }, comTitulo ? titulo : null,
          h('table', { class: 'rel-tab ' + classe }, h('thead', null, linhaCab.cloneNode(true)), corpo));
        caixa.append(bloco);
        return bloco;
      };
      let bloco = abrir(true);
      for (const tr of linhas) {
        corpo.append(tr);
        if (sobrou()) continue;
        if (corpo.children.length === 1 && caixa.children.length === 1) continue; // linha maior que a página
        tr.remove();
        const soCabecalho = !corpo.children.length;
        if (soCabecalho) bloco.remove();
        nova();
        bloco = abrir(soCabecalho);
        corpo.append(tr);
      }
    }
    function numerar() {
      const lista = todas();
      lista.forEach((p, k) => {
        p.querySelector('.pg').textContent = k + 1;
        p.querySelector('.tot').textContent = lista.length;
      });
      return lista;
    }
    nova();
    return { add, continuacao, tabela, numerar };
  }

  raiz.Paginas = { criar, pedacos };
})(this);
