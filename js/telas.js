/* Início, dados da Vita Pet e locais da fábrica. */
(function (raiz) {
  'use strict';
  const { h } = U;

  const IDENT = ['Denominação do interessado', 'Nº Registro', 'Endereço', 'Município/UF', 'CNPJ/CPF', 'CEP', 'Telefone', 'E-mail', 'Coordenada geográfica', 'Nº Processo SEI'];
  const nomeDe = () => 'Vita Pet'; // nome curto das telas; a razão social vai no relatório
  const novoLocal = (nome, id) => ({ id: id || U.uuid(), nome, ativo: true });

  /* O app é só da Vita Pet: um único registro, criado sozinho no primeiro uso.
   * (Quem já tinha cadastrado no teste continua com o mesmo registro.) */
  async function empresa() {
    const lista = await DB.listar('estabelecimentos');
    let e = lista.find((x) => x.id === 'vitapet') || lista[0];
    if (!e) {
      e = { id: 'vitapet', ident: { [IDENT[0]]: 'Vita Pet' }, rt: {}, // IDs fixos nos locais sugeridos: dois aparelhos novos não criam locais repetidos.
        locais: App.dados.regras.locais_sugeridos.map((n, k) => novoLocal(n, 'padrao-' + (k + 1))) };
      // Só neste aparelho até alguém mudar algo, para não passar por cima do que está no servidor.
      await DB.gravarLocal('estabelecimentos', e);
    }
    if (!e.preenchido) await preencher(e);
    return e;
  }

  /* Uma única vez: completa os campos vazios com o arquivo local da empresa (se ele existir).
   * Esse arquivo não vai para o repositório nem para o endereço público. */
  async function preencher(e) {
    try {
      const r = await fetch('dados/empresa.local.json', { cache: 'no-store' });
      if (!r.ok) return;
      const d = await r.json();
      for (const [k, v] of Object.entries(d.ident)) if (!e.ident[k] || (k === IDENT[0] && e.ident[k] === 'Vita Pet')) e.ident[k] = v;
      for (const [k, v] of Object.entries(d.rt)) if (!e.rt[k]) e.rt[k] = v;
      e.preenchido = true;
      await DB.gravar('estabelecimentos', e);
    } catch (erro) { console.warn('Sem dados locais da empresa:', erro); }
  }

  async function inicio() {
    const est = await empresa();
    const avs = await DB.listar('avaliacoes');
    avs.sort((a, b) => (b.data + b.criada).localeCompare(a.data + a.criada));

    function cartaoNova() {
      const data = h('input', { type: 'date', value: U.hoje() });
      return h('div', { class: 'cartao destaque' }, h('h2', null, 'Nova avaliação'),
        h('label', { class: 'campo' }, h('span', null, 'Data'), data),
        h('button', { class: 'btn ouro grande', onclick: async () => {
          const av = { id: U.uuid(), estabelecimento_id: est.id, data: data.value || U.hoje(), criada: new Date().toISOString(), status: 'ABERTA',
            respostas: {}, nc_texto: {}, comentarios: '', conclusao: null, risco_intrinseco: '' };
          await DB.gravar('avaliacoes', av);
          App.ir('#/avaliacao/' + av.id);
        } }, 'Começar'));
    }

    return h('div', { class: 'pagina estreita' }, Sinc.avisoGeral(), cartaoNova(),
      h('h2', null, 'Avaliações'),
      avs.length ? h('div', { class: 'lista' }, ...avs.map((a) => {
        const r = Nota.calcular(App.dados.checklist, a.respostas, App.dados.regras);
        return h('a', { class: 'cartao visita' + (a.status === 'ABERTA' ? ' aberta' : ''), href: '#/avaliacao/' + a.id },
          h('strong', null, `${U.data(a.data)} · ${a.status === 'ABERTA' ? 'em andamento' : 'fechada'}`),
          h('div', null, r.avaliados ? `${r.avaliados} avaliados · ${r.falhas.length} não conformidade(s) · ${r.falhasRR.length} em item RR` : 'Nada avaliado ainda'));
      })) : h('p', { class: 'vazio' }, 'Nenhuma avaliação ainda.'),
      h('p', { class: 'dica' }, Servidor.ativo() ? 'Os dados são guardados neste aparelho e na planilha do Google.' : 'Os dados ficam só neste aparelho e neste navegador.'));
  }

  async function dadosEmpresa() {
    const e = await empresa();
    const entradas = IDENT.map((rotulo) => [rotulo, h('input', { type: 'text', value: e.ident[rotulo] || '' })]);
    const rtNome = h('input', { type: 'text', value: e.rt.nome || '' });
    const rtInsc = h('input', { type: 'text', value: e.rt.inscricao || '' });
    const campo = (rotulo, el) => h('label', { class: 'campo' }, h('span', null, rotulo), el);
    return h('div', { class: 'pagina estreita' },
      h('h1', null, 'Dados da Vita Pet'),
      h('div', { class: 'cartao' }, ...entradas.map(([r, el]) => campo(r, el)),
        h('h2', null, 'Responsável técnico'),
        campo('Nome', rtNome), campo('Inscrição no conselho', rtInsc),
        h('div', { class: 'botoes' },
          h('button', { class: 'btn primario', onclick: async () => {
            for (const [r, el] of entradas) e.ident[r] = el.value.trim();
            e.rt = { nome: rtNome.value.trim(), inscricao: rtInsc.value.trim() };
            if (!e.ident[IDENT[0]]) { U.aviso('Preencha a denominação do interessado.', 'erro'); return; }
            await DB.gravar('estabelecimentos', e);
            U.aviso('Dados salvos.');
            App.ir('#/inicio');
          } }, 'Salvar'),
          h('a', { class: 'btn secundario', href: '#/inicio' }, 'Cancelar'))));
  }

  async function locais() {
    const e = await empresa();
    const usados = new Set((await DB.listar('avaliacoes')).filter((a) => a.estabelecimento_id === e.id)
      .flatMap((a) => Object.values(a.respostas).flatMap((r) => r.locais || [])));
    const lista = h('div', { class: 'lista' });
    const gravar = async () => { await DB.gravar('estabelecimentos', e); desenhar(); };
    const mover = (k, d) => { const [x] = e.locais.splice(k, 1); e.locais.splice(k + d, 0, x); gravar(); };
    function desenhar() {
      lista.replaceChildren(...e.locais.map((l, k) => h('div', { class: 'cartao linha-cad' + (l.ativo ? '' : ' inativo') },
        h('input', { type: 'text', value: l.nome, 'aria-label': 'Nome do local', onchange: (ev) => {
          const v = ev.target.value.trim();
          if (v) l.nome = v; else ev.target.value = l.nome;
          gravar();
        } }),
        h('div', { class: 'botoes' },
          h('button', { class: 'btn secundario pequeno', disabled: k === 0, title: 'Subir', 'aria-label': 'Subir', onclick: () => mover(k, -1) }, '↑'),
          h('button', { class: 'btn secundario pequeno', disabled: k === e.locais.length - 1, title: 'Descer', 'aria-label': 'Descer', onclick: () => mover(k, 1) }, '↓'),
          h('button', { class: 'btn secundario pequeno', onclick: () => { l.ativo = !l.ativo; gravar(); } }, l.ativo ? 'Desativar' : 'Reativar'),
          h('button', { class: 'link perigo', onclick: async () => {
            if (usados.has(l.id)) { l.ativo = false; await gravar(); U.aviso('Local já usado em avaliação: foi só desativado.'); return; }
            if (!(await U.confirmar('Apagar este local?', l.nome, 'Apagar', true))) return;
            e.locais.splice(e.locais.indexOf(l), 1);
            gravar();
          } }, 'Apagar')))));
    }
    desenhar();
    const novo = h('input', { type: 'text', placeholder: 'Nome do novo local', 'aria-label': 'Nome do novo local' });
    return h('div', { class: 'pagina estreita' },
      h('h1', null, 'Locais da fábrica'),
      h('div', { class: 'cartao linha-cad' }, novo, h('button', { class: 'btn primario', onclick: () => {
        const v = novo.value.trim();
        if (!v) return;
        e.locais.push(novoLocal(v));
        novo.value = '';
        gravar();
      } }, 'Incluir')),
      lista,
      h('a', { class: 'btn secundario', href: '#/inicio' }, 'Voltar'));
  }

  App.registrar('inicio', inicio);
  App.registrar('empresa', dadosEmpresa);
  App.registrar('locais', locais);
  raiz.Telas = { nomeDe, novoLocal, empresa };
})(this);
