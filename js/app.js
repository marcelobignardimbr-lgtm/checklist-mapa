/* Navegação entre telas (pelo endereço #/...), dados do checklist e barra do topo. */
(function (raiz) {
  'use strict';
  const { h } = U;
  const rotas = {};
  const dados = {};

  const registrar = (nome, fn) => { rotas[nome] = fn; };

  function ir(caminho) {
    if (location.hash === caminho) mostrar();
    else location.hash = caminho;
  }

  async function mostrar() {
    const partes = (location.hash.replace(/^#\/?/, '') || 'inicio').split('/');
    let nome = rotas[partes[0]] ? partes[0] : 'inicio';
    let params = partes.slice(1).map(decodeURIComponent);
    // Com servidor, só entra com usuário e senha.
    const entrou = !Servidor.ativo() || !!Dados.sessao();
    if (!entrou) { nome = 'login'; params = []; }
    else if (nome === 'login') nome = 'inicio';
    document.querySelector('#topo nav').hidden = !entrou;
    document.body.dataset.tela = nome;
    Sinc.desenhar();
    const area = document.getElementById('conteudo');
    try {
      area.replaceChildren(await rotas[nome](...params));
      window.scrollTo(0, 0);
    } catch (e) {
      console.error(e);
      area.replaceChildren(h('div', { class: 'cartao erro' }, h('h2', null, 'Algo deu errado'), h('p', null, e.message || String(e)),
        h('button', { class: 'btn primario', onclick: () => ir('#/inicio') }, 'Voltar ao início')));
    }
  }

  async function lerJson(caminho) {
    const r = await fetch(caminho);
    if (!r.ok) throw new Error('Não foi possível ler ' + caminho);
    return r.json();
  }

  async function iniciar() {
    const topo = document.getElementById('topo');
    topo.append(
      h('a', { class: 'marca', href: '#/inicio' }, h('span', { class: 'marca-icone', 'aria-hidden': 'true' }, '✓'), 'Checklist MAPA'),
      h('nav', null, h('a', { href: '#/inicio' }, 'Início'), h('a', { href: '#/planos/todas' }, 'Plano de ação'), h('a', { href: '#/empresa' }, 'Dados da empresa'), h('a', { href: '#/locais' }, 'Locais'), h('a', { href: '#/ajuda' }, 'Ajuda'),
        Servidor.ativo() ? h('a', { href: '#/conta' }, 'Conta') : null,
        h('span', { id: 'sinc', class: 'sinc', hidden: true, 'aria-live': 'polite' })));
    const medir = () => document.documentElement.style.setProperty('--altura-topo', topo.offsetHeight + 'px');
    if (window.ResizeObserver) new ResizeObserver(medir).observe(topo);
    medir();
    const rede = () => document.body.classList.toggle('sem-rede', !navigator.onLine);
    window.addEventListener('online', rede);
    window.addEventListener('offline', rede);
    rede();
    // No computador de teste (localhost) o modo sem internet fica desligado (?offline=1 liga).
    const local = ['localhost', '127.0.0.1'].includes(location.hostname) && !/[?&]offline=1/.test(location.search);
    if ('serviceWorker' in navigator && location.protocol !== 'file:' && !local) {
      // Versão nova publicada: o app troca sozinho e recarrega uma vez (menos no meio de uma digitação).
      const tinhaVersao = !!navigator.serviceWorker.controller;
      let recarregou = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!tinhaVersao || recarregou) return;
        recarregou = true;
        if (document.activeElement && document.activeElement.matches('textarea, input')) U.aviso('Há uma versão nova do app. Ela entra na próxima vez que você abrir.');
        else location.reload();
      });
      navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch((e) => console.warn('Sem modo offline:', e));
    }
    try {
      [dados.checklist, dados.regras] = await Promise.all([lerJson('dados/checklist.json'), lerJson('dados/regras.json')]);
    } catch (e) {
      document.getElementById('conteudo').textContent = e.message;
      return;
    }
    // Pede ao navegador para não apagar os dados do aparelho quando faltar espaço.
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    window.addEventListener('hashchange', mostrar);
    await mostrar();
    if (Servidor.ativo()) Sinc.iniciar();
  }

  raiz.App = { registrar, ir, mostrar, iniciar, dados };
})(this);
