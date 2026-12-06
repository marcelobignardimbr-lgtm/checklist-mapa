/* Assinaturas com o dedo (ou mouse): de quem avaliou e do responsável pelo estabelecimento.
 * Quadro igual ao do app do O Pão. Guardadas na avaliação como imagem PNG. */
(function (raiz) {
  'use strict';
  const { h } = U;
  const LW = 600, LH = 200;

  function quadro(obter, salvar, editavel) {
    const tela = h('canvas', { class: 'assinatura-tela', width: LW, height: LH, 'aria-label': 'Espaço para assinar com o dedo' });
    const ctx = tela.getContext('2d');
    const limpar = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, LW, LH); };
    const carregar = (src) => { limpar(); if (!src) return; const img = new Image(); img.onload = () => ctx.drawImage(img, 0, 0, LW, LH); img.src = src; };
    carregar(obter().imagem);
    let ultimo = null, riscou = false;
    const ponto = (e) => { const r = tela.getBoundingClientRect(); return [(e.clientX - r.left) * LW / r.width, (e.clientY - r.top) * LH / r.height]; };
    tela.addEventListener('pointerdown', (e) => { if (!editavel) return; tela.setPointerCapture(e.pointerId); ultimo = ponto(e); e.preventDefault(); });
    tela.addEventListener('pointermove', (e) => {
      if (!ultimo) return;
      const p = ponto(e);
      ctx.strokeStyle = '#1f1f21'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(...ultimo); ctx.lineTo(...p); ctx.stroke();
      ultimo = p; riscou = true;
    });
    const soltar = () => {
      if (!ultimo) return;
      ultimo = null;
      if (riscou) { obter().imagem = tela.toDataURL('image/png'); obter().data = new Date().toISOString(); salvar(); }
    };
    tela.addEventListener('pointerup', soltar);
    tela.addEventListener('pointercancel', soltar);
    const botaoLimpar = editavel ? h('button', { class: 'btn secundario pequeno', type: 'button', onclick: () => {
      limpar(); riscou = false; obter().imagem = ''; salvar();
    } }, 'Limpar assinatura') : null;
    return { tela, carregar, botaoLimpar };
  }

  /* Os dois quadros, para a tela de resumo. */
  function blocos(av, est, salvar, editavel) {
    const avaliador = () => av.assinatura_avaliador || (av.assinatura_avaliador = { imagem: '' });
    const resp = () => av.assinatura || (av.assinatura = { nome: '', cargo: '', imagem: '' });
    const qa = quadro(avaliador, salvar, editavel);
    const qr = quadro(resp, salvar, editavel);

    const usarUltima = h('button', { class: 'btn secundario pequeno', type: 'button', hidden: true }, 'Usar a da minha última avaliação');
    if (editavel) DB.listar('avaliacoes').then((lista) => {
      const ultima = lista.filter((x) => x.id !== av.id && x.assinatura_avaliador && x.assinatura_avaliador.imagem)
        .sort((a, b) => String(b.assinatura_avaliador.data || '').localeCompare(String(a.assinatura_avaliador.data || '')))[0];
      if (!ultima) return;
      usarUltima.hidden = false;
      usarUltima.onclick = () => {
        avaliador().imagem = ultima.assinatura_avaliador.imagem; avaliador().data = new Date().toISOString();
        qa.carregar(avaliador().imagem); salvar();
      };
    });

    const campo = (rotulo, chave) => h('label', { class: 'campo' }, h('span', null, rotulo),
      h('input', { type: 'text', disabled: !editavel, value: (av.assinatura || {})[chave] || '', autocomplete: 'off', oninput: (e) => { resp()[chave] = e.target.value; salvar(); } }));

    return [
      h('div', { class: 'cartao' }, h('h3', null, `Assinatura de quem avaliou${est.rt.nome ? ` (${est.rt.nome})` : ''}`), qa.tela,
        h('div', { class: 'botoes' }, usarUltima, qa.botaoLimpar)),
      h('div', { class: 'cartao' }, h('h3', null, 'Assinatura do responsável pelo estabelecimento (opcional)'),
        campo('Nome', 'nome'), campo('Cargo ou RG/CPF (opcional)', 'cargo'), qr.tela, h('div', { class: 'botoes' }, qr.botaoLimpar)),
    ];
  }

  /* Para o relatório (página A4). soResponsavel: modelo do plano de ação do MAPA. */
  function noRelatorio(av, est, soResponsavel) {
    const um = (imagem, nome, papel) => h('div', { class: 'rel-assin' },
      h('div', { class: 'img' }, imagem ? h('img', { src: imagem, alt: '' }) : null),
      h('div', { class: 'lin' }), h('div', { class: 'nome' }, nome || ' '), h('div', { class: 'cargo' }, papel));
    const r = av.assinatura || {};
    return h('div', { class: 'rel-assinaturas' },
      soResponsavel ? null : um((av.assinatura_avaliador || {}).imagem, est.rt.nome, ['Quem avaliou', est.rt.inscricao].filter(Boolean).join(' · ')),
      um(r.imagem, r.nome, ['Responsável pelo estabelecimento', r.cargo].filter(Boolean).join(' · ')));
  }

  raiz.Assinaturas = { blocos, noRelatorio };
})(this);
