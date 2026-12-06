/* Sincronização com o servidor.
 *
 * Toda gravação vai primeiro para o aparelho e entra na fila (ver db.js). Com internet, a fila é
 * enviada e o aparelho recebe o que mudou no servidor. Se dois aparelhos mudaram o mesmo registro,
 * as mudanças são juntadas campo a campo; só quando o MESMO campo mudou nos dois vale o que este
 * aparelho tem. Enquanto a pessoa digita ou há janela aberta, o que chega espera, para a tela não
 * gravar por cima do que veio de fora.
 */
(function (raiz) {
  'use strict';
  const { h } = U;

  const LOTE = 25;
  let rodando = null;
  let deNovo = false;
  let timer = null;
  let estado = { tipo: 'ok', pendentes: 0, recusados: [] };

  /* ---------- juntar duas versões ---------- */
  const objeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const marca = (x) => (objeto(x) && x.id !== undefined ? 'id:' + x.id : JSON.stringify(x));

  /* base = como estava quando os dois aparelhos eram iguais; local = este aparelho; remoto = servidor.
   * semBase: o registro nasceu nos dois lados (ex.: linha do plano criada sozinha); o servidor vale. */
  function juntar(base, local, remoto, semBase) {
    if (DB.igual(local, remoto)) return local;
    if (!semBase) {
      if (DB.igual(local, base)) return remoto;
      if (DB.igual(remoto, base)) return local;
    }
    if (local === undefined) return remoto;
    if (remoto === undefined) return local;
    if (objeto(local) && objeto(remoto)) {
      const r = {};
      for (const k of new Set([...Object.keys(local), ...Object.keys(remoto)])) {
        const v = juntar(objeto(base) ? base[k] : undefined, local[k], remoto[k], semBase);
        if (v !== undefined) r[k] = v;
      }
      return r;
    }
    if (Array.isArray(local) && Array.isArray(remoto)) {
      // Listas (locais, fotos, histórico): soma o que cada lado incluiu e tira o que um deles removeu.
      const antes = new Map((Array.isArray(base) ? base : []).map((x) => [marca(x), x]));
      const doRemoto = new Map(remoto.map((x) => [marca(x), x]));
      const doLocal = new Set(local.map(marca));
      const r = [];
      for (const x of local) {
        const k = marca(x);
        if (doRemoto.has(k)) r.push(juntar(antes.get(k), x, doRemoto.get(k), semBase));
        else if (semBase || !antes.has(k)) r.push(x);
      }
      for (const x of remoto) {
        const k = marca(x);
        if (!doLocal.has(k) && (semBase || !antes.has(k))) r.push(x);
      }
      return r;
    }
    return semBase ? remoto : local;
  }

  /* ---------- ciclo ---------- */
  function agendar(ms = 3000) {
    if (!Servidor.ativo()) return;
    clearTimeout(timer);
    timer = setTimeout(sincronizar, ms);
  }

  function sincronizar() {
    if (rodando) { deNovo = true; return rodando; }
    rodando = rodar()
      .catch((e) => { console.warn('Sincronização:', e); return atualizar('erro'); })
      .finally(() => {
        rodando = null;
        if (deNovo) { deNovo = false; agendar(500); }
      });
    return rodando;
  }

  async function agora() {
    while (rodando) await rodando;
    return sincronizar();
  }

  /* A tela está sendo usada? Então não troca os dados por baixo dela. */
  function ocupado() {
    if (document.body.dataset.tela === 'login') return false;
    // No relatório, redesenhar jogaria fora o PDF preparado: o que chegar entra ao sair da tela.
    if (document.body.dataset.tela === 'relatorio') return true;
    const a = document.activeElement;
    return !!(a && a.matches('textarea, select, input:not([type=checkbox]):not([type=radio]):not([type=file])'))
      || !!document.querySelector('.modal-fundo, .camera-fundo, .marcar-fundo')
      || Date.now() - DB.ultimaEscrita() < 1500;
  }

  const gravarVersao = (chave, versao) => DB.gravarLocal('versoes', { id: chave, versao });

  async function excluirDoAparelho(tabela, id) {
    await DB.apagarLocal(tabela, id);
    if (tabela === 'avaliacoes') for (const f of await DB.listar('fotos')) if (f.visita_id === id) await DB.apagarLocal('fotos', f.id);
  }

  /* Aplica o resultado de um envio. Devolve 'mudou', 'esperar' ou nada. */
  async function aplicarResultado(m, res) {
    const chave = `${m.tabela}:${m.id}`;
    const item = await DB.obter('fila', chave);
    if (!item) return;
    const semMudancaNova = item.fila_id === res.fila_id;

    if (res.ok) {
      await gravarVersao(chave, res.versao);
      if (semMudancaNova) {
        await DB.apagarLocal('fila', chave);
        // O servidor pode ter ajustado algo (número repetido do plano).
        if (res.reg && !m.excluido && !DB.igual(res.reg, m.reg)) { await DB.gravarLocal(m.tabela, res.reg); return 'mudou'; }
      } else {
        // Mudou de novo enquanto enviava: a nova base é o que acabou de ser aceito.
        item.base = res.reg || m.reg || null;
        item.base_versao = res.versao;
        await DB.gravarLocal('fila', item);
      }
      return;
    }
    if (res.codigo === 'excluido') { // excluído em outro aparelho: a exclusão vale
      await excluirDoAparelho(m.tabela, m.id);
      await DB.apagarLocal('fila', chave);
      await gravarVersao(chave, res.versao);
      return 'mudou';
    }
    if (res.codigo === 'conflito') {
      if (ocupado()) return 'esperar';
      const local = await DB.obter(m.tabela, m.id);
      if (!local) return;
      const junto = juntar(item.base, local, res.reg, !item.base);
      await DB.gravarLocal(m.tabela, junto);
      await gravarVersao(chave, res.versao);
      if (DB.igual(junto, res.reg)) await DB.apagarLocal('fila', chave);
      else await DB.gravarLocal('fila', { ...item, fila_id: U.uuid(), base: res.reg, base_versao: res.versao });
      return 'mudou';
    }
    if (semMudancaNova) { item.erro = res.erro || 'Recusado pelo servidor.'; await DB.gravarLocal('fila', item); }
  }

  /* O que veio do servidor. */
  async function aplicarRecebido(x) {
    const chave = `${x.tabela}:${x.id}`;
    if (await DB.obter('fila', chave)) return; // tem mudança daqui: o envio resolve
    const v = await DB.obter('versoes', chave);
    if (v && v.versao === x.versao) return;
    const local = await DB.obter(x.tabela, x.id);
    const igual = x.excluido ? !local : DB.igual(local, x.reg);
    if (!igual && ocupado()) return 'esperar';
    if (x.excluido) await excluirDoAparelho(x.tabela, x.id);
    else await DB.gravarLocal(x.tabela, x.reg);
    await gravarVersao(chave, x.versao);
    return igual ? undefined : 'mudou';
  }

  async function atualizar(tipo) {
    const s = Dados.sessao();
    if (!s) return;
    const fila = await DB.listar('fila');
    const fotos = await Fotos.pendentes(s);
    mudarEstado({ tipo, pendentes: fila.filter((x) => !x.erro).length + fotos.filter((f) => !f.erro).length, recusados: fila.filter((x) => x.erro) });
  }

  function falhaDeEnvio(e) {
    if (e.codigo === 'sessao') {
      const s = Dados.sessao();
      if (s) { delete s.token; Dados.gravarSessao(s); }
      return atualizar('entrar');
    }
    agendar(60000);
    return atualizar(e.rede ? 'offline' : 'erro');
  }

  async function rodar() {
    if (!Servidor.ativo()) return;
    const s = Dados.sessao();
    if (!s) return;
    if (!s.token) return atualizar('entrar');
    if (!navigator.onLine) return atualizar('offline');
    await atualizar('enviando');

    let mudou = false;
    let esperar = false;
    for (let volta = 0; volta < 20 && !esperar; volta++) {
      const mudancas = [];
      await DB.travar(async () => {
        for (const x of (await DB.listar('fila')).filter((q) => !q.erro).slice(0, LOTE)) {
          const reg = x.excluido ? null : await DB.obter(x.tabela, x.reg_id);
          if (!x.excluido && !reg) { await DB.apagarLocal('fila', x.id); continue; }
          mudancas.push({ fila_id: x.fila_id, tabela: x.tabela, id: x.reg_id, base_versao: x.base_versao, excluido: x.excluido, reg });
        }
      });
      const chaveDesde = 'desde:' + s.id;
      const desde = ((await DB.obter('config', chaveDesde)) || {}).valor || 0;
      let r;
      try { r = await Servidor.chamar('sincronizar', { token: s.token, mudancas, desde }); }
      catch (e) { return falhaDeEnvio(e); }
      if (!Dados.sessao()) return;

      await DB.travar(async () => {
        const anotar = (o) => { if (o === 'mudou') mudou = true; if (o === 'esperar') esperar = true; };
        for (const res of r.resultados || []) {
          const m = mudancas.find((x) => x.fila_id === res.fila_id);
          if (m) anotar(await aplicarResultado(m, res));
        }
        for (const x of r.registros || []) anotar(await aplicarRecebido(x));
        // Se algo ficou esperando a tela, pede de novo na próxima vez.
        if (!esperar) await DB.gravarLocal('config', { id: chaveDesde, valor: r.ate || desde });
      });

      const atual = Dados.sessao();
      if (r.usuario && atual && (atual.nome !== r.usuario.nome || atual.perfil !== r.usuario.perfil)) {
        Dados.gravarSessao({ ...atual, nome: r.usuario.nome, perfil: r.usuario.perfil });
      }
      if (!(await DB.listar('fila')).some((x) => !x.erro)) break;
    }

    // Fotos depois: o servidor precisa conhecer a avaliação de cada uma.
    try { await Fotos.enviarPendentes(s); }
    catch (e) { return falhaDeEnvio(e); }
    await atualizar('ok');
    if (esperar) agendar(8000);
    if (mudou) await redesenhar();
  }

  /* Mostra o que chegou, sem tirar a pessoa do lugar. */
  async function redesenhar() {
    if (['login', 'conta'].includes(document.body.dataset.tela)) return;
    const y = window.scrollY;
    await App.mostrar();
    window.scrollTo(0, y);
  }

  /* ---------- indicador no topo e avisos ---------- */
  function mudarEstado(e) {
    estado = e;
    desenhar();
    window.dispatchEvent(new CustomEvent('checklist:sinc'));
  }

  function motivo() {
    if (estado.tipo === 'offline' || !navigator.onLine) return ' (sem internet agora)';
    if (estado.tipo === 'entrar' || Dados.semToken()) return ' (é preciso sair e entrar de novo, com internet)';
    if (estado.tipo === 'erro') return ' (falha ao falar com o servidor)';
    return '';
  }

  async function entrarDeNovo() {
    if (!(await U.confirmar('Entrar de novo', 'Para enviar ao servidor, entre de novo com usuário e senha (precisa de internet). Nada do que está neste aparelho é perdido.', 'Entrar'))) return;
    Dados.sair();
    App.ir('#/login');
  }

  async function mostrarRecusados() {
    const nomes = { avaliacoes: 'Avaliação', planos: 'Linha do plano', estabelecimentos: 'Dados da empresa' };
    const texto = estado.recusados.map((x) => `${nomes[x.tabela] || x.tabela}: ${x.erro}`).join(' · ');
    if (!(await U.confirmar('O servidor recusou', `${texto} Tentar enviar de novo?`, 'Tentar de novo'))) return;
    for (const x of estado.recusados) await DB.gravarLocal('fila', { ...x, erro: null, fila_id: U.uuid() });
    sincronizar();
  }

  function desenhar() {
    const el = document.getElementById('sinc');
    if (!el) return;
    el.replaceChildren();
    if (!Servidor.ativo() || !Dados.sessao()) { el.hidden = true; return; }
    el.hidden = false;
    const p = estado.pendentes;
    const a = p ? ` · ${p} a enviar` : '';
    let texto, classe = estado.tipo, acao = null;
    if (estado.tipo === 'entrar') { texto = 'Entre de novo para enviar' + a; acao = entrarDeNovo; }
    else if (estado.tipo === 'offline') texto = 'Sem conexão' + a;
    else if (estado.tipo === 'enviando') texto = 'Sincronizando…';
    else if (estado.tipo === 'erro') { texto = 'Falha ao sincronizar' + a; acao = () => sincronizar(); }
    else { texto = p ? `${p} a enviar` : 'Sincronizado'; acao = () => sincronizar(); }
    const n = estado.recusados.length;
    if (n && estado.tipo !== 'entrar') { texto = `${n} não enviado${n > 1 ? 's' : ''}`; classe = 'erro'; acao = mostrarRecusados; }
    el.className = 'sinc ' + classe;
    el.append(acao ? h('button', { class: 'link', onclick: acao }, texto) : h('span', null, texto));
  }

  /* Aviso no Início quando ainda há algo só neste aparelho. */
  function avisoGeral() {
    if (!Servidor.ativo()) return null;
    const el = h('div', { class: 'envio-geral' });
    let visto = false;
    const refazer = async () => {
      if (el.isConnected) visto = true;
      else if (visto) { window.removeEventListener('checklist:sinc', refazer); return; }
      const s = Dados.sessao();
      if (!s) return;
      const registros = (await DB.listar('fila')).length;
      const fotos = (await Fotos.pendentes(s)).length;
      if ((!registros && !fotos) || estado.tipo === 'enviando') { el.replaceChildren(); el.className = 'envio-geral'; return; }
      el.className = 'envio-geral cartao alerta';
      const itens = [registros ? `${registros} ${registros === 1 ? 'alteração' : 'alterações'}` : null, fotos ? `${fotos} ${fotos === 1 ? 'foto' : 'fotos'}` : null].filter(Boolean).join(' e ');
      el.replaceChildren(h('strong', null, `Ainda não enviado ao servidor: ${itens}${motivo()}.`),
        h('p', null, 'Está guardado neste aparelho e sobe sozinho quando houver internet, com o app aberto. Não apague os dados do navegador antes disso.'));
    };
    window.addEventListener('checklist:sinc', refazer);
    setTimeout(refazer);
    return el;
  }

  function iniciar() {
    window.addEventListener('online', () => agendar(500));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') agendar(500); });
    setInterval(() => { if (document.visibilityState === 'visible') sincronizar(); }, 60000);
    agendar(500);
  }

  raiz.Sinc = { juntar, agendar, sincronizar, agora, desenhar, avisoGeral, iniciar };
})(this);
