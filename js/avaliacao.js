/* Preenchimento por seção e resumo. Tudo é salvo a cada toque. */
(function (raiz) {
  'use strict';
  const { h } = U;

  const ROTULOS = { C: 'Conforme', NC: 'Não conforme', SIM: 'SIM', NAO: 'NÃO', NA: 'Não aplicável', NAV: 'Não avaliado' };
  const FREQ = { BAIXISSIMO: 'Baixíssimo', BAIXO: 'Baixo', MEDIO: 'Médio', ALTO: 'Alto', ALTISSIMO: 'Altíssimo' };
  let soRR = false;

  async function tela(id, secao) {
    const av = await DB.obter('avaliacoes', id);
    if (!av) throw new Error('Avaliação não encontrada.');
    const est = await DB.obter('estabelecimentos', av.estabelecimento_id);
    const { checklist, regras } = App.dados;
    const aberta = av.status === 'ABERTA';
    const salvar = () => DB.gravar('avaliacoes', av);
    const planos = (await Plano.carregar()).filter((q) => q.av.id !== av.id);
    const atrasadasAntes = planos.filter((q) => q.s.atrasada).length; // para o item 3 do termo
    const salvarDepois = U.debounce(salvar, 400);
    const aoDigitar = (fn) => (e) => { fn(e.target.value); salvarDepois(); };

    const secoes = checklist.secoes;
    const atual = secao === 'resumo' ? 'resumo' : (secoes.find((s) => s.id === secao) || secoes[0]).id;
    const placar = h('div', { class: 'placar-vivo', role: 'status' });
    const atualizarPlacar = () => {
      const r = Nota.calcular(checklist, av.respostas, regras);
      placar.textContent = `${r.avaliados + r.naoAplicaveis} de ${r.avaliados + r.naoAplicaveis + r.naoAvaliados} respondidos · Índice interno ${r.avaliados ? `${r.indice} (${r.faixa})` : '—'} · Falhas em RR: ${r.falhasRR.length}`;
    };

    const abas = h('div', { class: 'abas' },
      ...secoes.map((s) => h('a', { class: 'aba' + (s.id === atual ? ' ativa' : ''), href: `#/avaliacao/${id}/${s.id}`, title: s.titulo }, s.id)),
      h('a', { class: 'aba' + (atual === 'resumo' ? ' ativa' : ''), href: `#/avaliacao/${id}/resumo` }, 'Resumo'));

    const cabecalho = h('div', { class: 'cabecalho-visita' },
      h('strong', null, `${Telas.nomeDe(est)} · ${U.data(av.data)}${aberta ? '' : ' · FECHADA'}`), placar, abas);

    const doPlano = atual === 'resumo' ? (await Plano.carregar()).filter((q) => q.av.id === av.id) : [];
    const corpo = atual === 'resumo' ? resumo() : paginaSecao(secoes.find((s) => s.id === atual));
    atualizarPlacar();
    // No celular a fileira de seções rola: deixa a atual à vista.
    requestAnimationFrame(() => {
      const ativa = abas.querySelector('.ativa');
      if (ativa) abas.scrollLeft += ativa.getBoundingClientRect().left - abas.getBoundingClientRect().left - abas.clientWidth / 2;
    });
    // Ao sair de um campo, grava na hora (não espera a pausa da digitação).
    return h('div', { class: 'pagina estreita', onfocusout: () => { if (aberta) salvar(); } }, cabecalho, corpo);

    /* ---------- seção ---------- */
    function textoAutomatico(s) {
      return s.itens.filter((i) => Nota.temFalha(i, av.respostas[i.n]))
        .map((i) => (av.respostas[i.n].obs || '').trim() || i.constatacao_modelo).join('\n');
    }

    function paginaSecao(s) {
      const k = secoes.indexOf(s);
      const ncArea = h('textarea', { rows: 4, disabled: !aberta, oninput: aoDigitar((v) => { av.nc_texto[s.id] = v; refazer.hidden = false; }) });
      const refazer = h('button', { class: 'link pequeno', type: 'button', onclick: () => { delete av.nc_texto[s.id]; salvar(); atualizarNc(); } }, 'Voltar ao texto automático');
      function atualizarNc() {
        const editado = av.nc_texto[s.id] !== undefined;
        ncArea.value = editado ? av.nc_texto[s.id] : textoAutomatico(s);
        ncArea.placeholder = 'Nenhuma não conformidade nesta seção.';
        refazer.hidden = !editado || !aberta;
      }
      atualizarNc();
      const itens = s.itens.filter((i) => !soRR || i.rr).map((i) => cartaoItem(i, atualizarNc));
      const seguinte = k < secoes.length - 1 ? secoes[k + 1].id : 'resumo';
      return h('div', null,
        h('h2', { class: 'titulo-secao' }, `${s.id}. ${s.titulo}`),
        h('label', { class: 'opcao' }, h('input', { type: 'checkbox', checked: soRR, onchange: (e) => { soRR = e.target.checked; App.mostrar(); } }), ' Só itens RR'),
        s.observacao ? h('p', { class: 'dica' }, s.observacao) : null,
        itens.length ? itens : h('p', { class: 'vazio' }, 'Esta seção não tem itens RR.'),
        h('div', { class: 'cartao' },
          h('label', { class: 'campo' }, h('span', null, 'Não conformidades desta seção'), ncArea), refazer),
        h('div', { class: 'rodape-secao' },
          k > 0 ? h('a', { class: 'btn secundario', href: `#/avaliacao/${id}/${secoes[k - 1].id}` }, '← Anterior') : h('span'),
          h('a', { class: 'btn primario', href: `#/avaliacao/${id}/${seguinte}` }, seguinte === 'resumo' ? 'Ver resumo →' : 'Próxima seção →')),
        h('div', { class: 'cartao atalhos-secao' },
          h('label', { class: 'campo' }, h('span', null, 'Pular para outra seção'),
            h('select', { onchange: (e) => App.ir(`#/avaliacao/${id}/${e.target.value}`) },
              ...secoes.map((x) => h('option', { value: x.id, selected: x.id === s.id }, `${x.id}. ${x.titulo}`)),
              h('option', { value: 'resumo' }, 'Resumo'))),
          // Prévia a qualquer momento, sem fechar o checklist; o "Voltar" de lá traz de volta a esta seção.
          h('button', { type: 'button', class: 'btn ouro grande', onclick: async () => {
            await salvar();
            App.previa = { av: id, secao: s.id, rolar: true };
            App.ir('#/relatorio/' + id);
          } }, 'Ver prévia do relatório')));
    }

    function cartaoItem(item, aoMudarSecao) {
      const cartao = h('div', { class: 'cartao item', id: 'item-' + item.n });
      const opcoes = item.falha === 'NC' ? ['C', 'NC', 'NA', 'NAV'] : ['SIM', 'NAO', 'NA', 'NAV'];
      const gravar = async () => {
        await salvar();
        atualizarPlacar();
        aoMudarSecao();
        for (const l of await Plano.sincronizar(av)) await PlanoTelas.perguntar(l);
        atualizarAtalho();
      };
      const atalho = h('p');
      async function atualizarAtalho() {
        const l = Nota.temFalha(item, av.respostas[item.n]) ? await DB.obter('planos', `${av.id}:${item.n}`) : null;
        atalho.replaceChildren(...(l ? [h('a', { href: '#/plano/' + l.id }, `Abrir plano de ação (${l.numero})`)] : []));
      }

      function responder(op) {
        const x = av.respostas[item.n] || (av.respostas[item.n] = {});
        const antes = x.r;
        if (op === 'NAV') delete x.r; else x.r = op;
        if (op === item.falha && antes !== op && item.rr) U.aviso(`Atenção: falha em item crítico (RR), item ${item.n}.`, 'erro');
        gravar();
        desenhar();
      }

      function desenhar() {
        const x = av.respostas[item.n] || {};
        const marcada = x.r || 'NAV';
        const falha = Nota.temFalha(item, x);
        const temAnotacao = (x.obs || '').trim() || (x.fotos && x.fotos.length);
        cartao.className = 'cartao item' + (falha ? ' falhou' : x.r ? ' respondido' : '');
        cartao.replaceChildren(...[
          h('div', { class: 'item-cab' }, h('span', { class: 'item-num' }, String(item.n)), h('div', { class: 'item-texto' }, item.texto)),
          item.rr || item.o ? h('div', { class: 'selos' },
            item.rr ? h('span', { class: 'selo rr' }, 'RR - Crítico') : null,
            item.o ? h('span', { class: 'selo obr' }, 'Obrigatório') : null) : null,
          item.lembrete_fiscalizacao ? h('p', { class: 'dica' }, item.lembrete_fiscalizacao) : null,
          item.n === 3 && atrasadasAntes ? h('p', { class: 'msg-erro' }, h('a', { href: '#/planos/todas' }, `${atrasadasAntes} ação(ões) de planos anteriores atrasada(s).`), ' Isso pode virar não conformidade neste item.') : null,
          h('div', { class: 'respostas', role: 'group', 'aria-label': 'Resposta do item ' + item.n }, ...opcoes.map((op) =>
            h('button', { type: 'button', disabled: !aberta, 'aria-pressed': String(marcada === op),
              class: 'resp' + (marcada === op ? ' marcada ' + (op === item.falha ? 'm-falha' : op === 'NA' || op === 'NAV' ? 'm-neutra' : 'm-ok') : ''),
              onclick: () => responder(op) }, ROTULOS[op]))),
          x.r === 'NA' ? blocoNA(x) : null,
          falha ? blocoFalha(x) : null,
          // Observação e foto em todo item; nos não respondidos aparece recolhido para não pesar a tela.
          falha || temAnotacao ? blocoObs(x, falha) : aberta ? h('button', { type: 'button', class: 'link pequeno', onclick: (e) => {
            const y = av.respostas[item.n] || (av.respostas[item.n] = {});
            e.target.replaceWith(blocoObs(y, false));
          } }, '＋ Observação ou foto') : null,
          atalho,
        ].filter(Boolean));
        atualizarAtalho();
      }

      function blocoNA(x) {
        return h('div', null,
          item.aplicavel_somente_se ? h('p', { class: 'dica' }, item.aplicavel_somente_se) : null,
          h('label', { class: 'campo' }, h('span', null, 'Justificativa curta (pode pular)'),
            h('input', { type: 'text', value: x.justificativa || '', disabled: !aberta, oninput: aoDigitar((v) => { x.justificativa = v; }) })));
      }

      function blocoFalha(x) {
        const pergunta = item.pergunta_grau ? h('div', { class: 'pergunta-grau' }, h('span', null, item.pergunta_grau),
          ...[[true, 'Sim'], [false, 'Não']].map(([v, r]) => h('button', { type: 'button', disabled: !aberta, 'aria-pressed': String(x.grave === v),
            class: 'resp' + (x.grave === v ? ' marcada m-neutra' : ''), onclick: () => { x.grave = v; gravar(); desenhar(); } }, r))) : null;

        const caixa = h('div');
        const porLocal = (escolhidos) => h('div', null,
          h('p', { class: 'dica' }, 'Se for diferente em cada local, escreva abaixo (opcional). Vazio = usa a observação geral.'),
          ...est.locais.filter((l) => escolhidos.includes(l.id)).map((l) => h('label', { class: 'campo' }, h('span', null, l.nome),
            h('input', { type: 'text', disabled: !aberta, value: (x.obs_local || {})[l.id] || '', oninput: aoDigitar((v) => { (x.obs_local || (x.obs_local = {}))[l.id] = v; }) }))));
        const desenharLocais = () => {
          const escolhidos = x.locais || (x.locais = []);
          const novo = h('input', { type: 'text', placeholder: 'Outro local', 'aria-label': 'Outro local' });
          const incluir = async () => {
            const v = novo.value.trim();
            if (!v) return;
            let l = est.locais.find((q) => q.nome.toLocaleLowerCase('pt-BR') === v.toLocaleLowerCase('pt-BR'));
            if (!l) { l = Telas.novoLocal(v); est.locais.push(l); }
            l.ativo = true;
            await DB.gravar('estabelecimentos', est);
            if (!escolhidos.includes(l.id)) escolhidos.push(l.id);
            await gravar();
            desenhar(); // outros itens pegam o local novo quando forem redesenhados
          };
          novo.addEventListener('keydown', (e) => { if (e.key === 'Enter') incluir(); });
          caixa.replaceChildren(...[
            h('div', { class: 'rotulo' }, 'Local da fábrica (pode marcar mais de um)'),
            h('div', { class: 'chips' }, ...est.locais.filter((l) => l.ativo || escolhidos.includes(l.id)).map((l) =>
              h('button', { type: 'button', disabled: !aberta, class: 'chip' + (escolhidos.includes(l.id) ? ' sel' : ''), 'aria-pressed': String(escolhidos.includes(l.id)),
                onclick: () => {
                  const k = escolhidos.indexOf(l.id);
                  if (k < 0) escolhidos.push(l.id); else escolhidos.splice(k, 1);
                  gravar();
                  desenharLocais();
                } }, l.nome))),
            escolhidos.length > 1 ? porLocal(escolhidos) : null,
            aberta ? h('div', { class: 'novo-local' }, novo, h('button', { type: 'button', class: 'btn secundario pequeno', onclick: incluir }, 'Incluir')) : null,
          ].filter(Boolean));
        };
        if (item.local_aberto || (x.locais && x.locais.length)) desenharLocais();
        else if (aberta) {
          caixa.append(h('button', { type: 'button', class: 'link pequeno', onclick: desenharLocais }, '＋ Informar local'));
        }
        return h('div', null, pergunta, caixa);
      }

      function blocoObs(x, falha) {
        const lista = x.fotos || (x.fotos = []);
        const marcas = x.marcas_fotos || (x.marcas_fotos = {});
        return h('div', null,
          h('label', { class: 'campo' }, h('span', null, falha ? 'Observação: o que foi encontrado' : 'Observação'),
            h('textarea', { rows: 2, disabled: !aberta, value: x.obs || '', placeholder: falha ? item.constatacao_modelo : '',
              oninput: aoDigitar((v) => { x.obs = v; aoMudarSecao(); }) })),
          Fotos.galeria(av.id, lista, aberta, salvar, marcas));
      }

      desenhar();
      return cartao;
    }

    /* ---------- resumo ---------- */
    function resumo() {
      const r = Nota.calcular(checklist, av.respostas, regras);
      const linhas = secoes.map((s) => {
        let ok = 0, falhas = 0, na = 0;
        for (const i of s.itens) {
          const x = av.respostas[i.n];
          if (!x || !x.r) continue;
          if (x.r === 'NA') na++; else if (Nota.temFalha(i, x)) falhas++; else ok++;
        }
        return h('tr', null, h('td', null, h('a', { href: `#/avaliacao/${id}/${s.id}` }, `${s.id}. ${s.titulo}`)),
          h('td', null, String(ok)), h('td', null, String(falhas)), h('td', null, String(na)));
      });
      const itemFalho = (i) => h('li', null,
        h('a', { href: `#/avaliacao/${id}/${i.secao}` }, `Item ${i.n}`), ': ',
        (av.respostas[i.n].obs || '').trim() || i.constatacao_modelo,
        i.o ? h('span', { class: 'selo obr' }, 'Obrigatório') : null);
      const outras = r.falhas.filter((i) => !i.rr);

      const opcoes = checklist.conclusao.opcoes;
      // Aberta: segue a sugestão até o usuário escolher. Ao fechar, a escolhida fica gravada.
      const escolhida = av.conclusao === null ? r.conclusao : av.conclusao;
      const dicaFreq = h('p', null);
      const mostrarFreq = () => {
        const f = regras.frequencia_meses[av.risco_intrinseco];
        dicaFreq.textContent = f ? `Frequência mínima de fiscalização estimada: a cada ${f[r.grau]} meses.` : '';
      };
      mostrarFreq();

      return h('div', null,
        h('h2', null, 'Resumo'),
        h('div', { class: 'cartao destaque' },
          h('p', { class: 'dica' }, 'Simulação interna. Não é a classificação oficial do MAPA.'),
          r.avaliados ? [
            h('p', { class: 'grande' }, `Grau regulatório estimado: ${r.grau}`),
            h('p', { class: 'grande' }, `Índice interno de atenção: ${r.indice} · ${r.faixa}`),
            r.limitada ? h('p', null, `Faixa limitada a "Atenção" porque há ${r.falhasRR.length ? 'falha em item RR' : 'falha de grau 2'}.`) : null,
            r.grave ? h('p', null, 'Há irregularidade grave nos itens 43 a 46: grau 2 e faixa Crítico.') : null,
            r.perguntasAbertas.length ? h('p', { class: 'msg-erro' }, `Falta responder a pergunta extra do(s) item(ns) ${r.perguntasAbertas.join(', ')}. Enquanto isso, o grau não sobe por causa deles.`) : null,
            h('label', { class: 'campo' }, h('span', null, 'Risco intrínseco do estabelecimento (opcional)'),
              h('select', { disabled: !aberta, onchange: (e) => { av.risco_intrinseco = e.target.value; salvar(); mostrarFreq(); } },
                h('option', { value: '' }, 'Não informado'),
                ...Object.entries(FREQ).map(([v, t]) => h('option', { value: v, selected: av.risco_intrinseco === v }, t)))),
            dicaFreq,
          ] : h('p', null, 'Nenhum item avaliado ainda: sem nota.')),
        h('p', { class: 'dica' }, `${r.naoAvaliados} item(ns) não avaliado(s).${r.naoAvaliados && r.avaliados ? ' A nota e a conclusão consideram só os avaliados.' : ''}`),
        h('div', { class: 'tabela-rolagem' }, h('table', { class: 'tabela' },
          h('thead', null, h('tr', null, h('th', null, 'Seção'), h('th', null, 'Sem falha'), h('th', null, 'Falhas'), h('th', null, 'Não aplic.'))),
          h('tbody', null, ...linhas))),
        h('div', { class: 'cartao' + (r.falhasRR.length ? ' alerta' : '') },
          h('h3', null, `Itens RR avaliados: ${r.rrAvaliados} | Falhas em RR: ${r.falhasRR.length}`),
          r.falhasRR.length ? h('ul', null, ...r.falhasRR.map(itemFalho)) : null),
        h('div', { class: 'cartao' }, h('h3', null, `Demais não conformidades: ${outras.length}`),
          outras.length ? h('ul', null, ...outras.map(itemFalho)) : null),
        h('div', { class: 'cartao' },
          h('label', { class: 'campo' }, h('span', null, 'H. Comentários gerais'),
            h('textarea', { rows: 4, disabled: !aberta, value: av.comentarios, oninput: aoDigitar((v) => { av.comentarios = v; }) }))),
        h('div', { class: 'cartao' }, h('h3', null, 'I. Conclusão'),
          h('p', { class: 'dica' }, av.conclusao !== null ? (aberta ? 'Escolhida por você.' : 'Conclusão registrada.')
            : r.conclusao === null ? 'Sem sugestão: nada avaliado.' : 'Sugestão calculada com os itens avaliados. Você pode trocar.'),
          h('div', { class: 'opcoes' }, ...opcoes.map((t, k) => h('label', { class: 'opcao' },
            h('input', { type: 'radio', name: 'conclusao', checked: escolhida === k, disabled: !aberta, onchange: () => { av.conclusao = k; salvar(); } }), ' ' + t))),
          aberta && av.conclusao !== null ? h('button', { class: 'link pequeno', onclick: async () => { av.conclusao = null; await salvar(); App.mostrar(); } }, 'Voltar à sugestão') : null),
        h('p', null, h('a', { class: 'btn ouro grande', href: '#/relatorio/' + av.id, onclick: () => { App.previa = null; } }, 'Relatório e PDF')),
        h('div', { class: 'cartao' }, h('h3', null, `Plano de ação desta avaliação: ${doPlano.length} linha(s)`),
          doPlano.length ? [h('div', { class: 'lista' }, ...doPlano.map((q) => PlanoTelas.cartao(q, est))),
            h('p', null, h('a', { href: '#/planos/' + av.id }, 'Abrir o plano desta avaliação'))]
            : h('p', { class: 'dica' }, 'Nenhuma falha registrada.')),
        ...Assinaturas.blocos(av, est, salvar, aberta),
        h('div', { class: 'botoes' },
          aberta
            ? h('button', { class: 'btn ouro grande', onclick: async () => {
              if (!(await U.confirmar('Fechar o checklist?', (r.naoAvaliados ? `${r.naoAvaliados} item(ns) ficam como "Não avaliado".` : 'Todos os itens foram respondidos.') +
                ((av.assinatura_avaliador || {}).imagem ? '' : ' Falta a sua assinatura.'), 'Fechar'))) return;
              av.conclusao_manual = av.conclusao !== null;
              if (av.conclusao === null) av.conclusao = r.conclusao;
              av.status = 'FECHADA';
              await salvar();
              App.mostrar();
            } }, 'Fechar checklist')
            : h('button', { class: 'btn secundario', onclick: async () => {
              av.status = 'ABERTA';
              if (!av.conclusao_manual) av.conclusao = null; // volta a seguir a sugestão
              await salvar();
              App.mostrar();
            } }, 'Reabrir para corrigir'),
          h('button', { class: 'link perigo', onclick: async () => {
            if (!(await U.confirmar('Excluir esta avaliação?', Servidor.ativo() ? 'As respostas e o plano de ação dela serão apagados em todos os aparelhos. Não dá para desfazer. As fotos já enviadas continuam na pasta do Drive.'
              : 'As respostas, as fotos e o plano de ação dela serão apagados deste aparelho. Não dá para desfazer.', 'Excluir', true))) return;
            for (const f of await DB.listar('fotos')) if (f.visita_id === av.id) await DB.apagar('fotos', f.id);
            for (const l of await DB.listar('planos')) if (l.avaliacao_id === av.id) await DB.apagar('planos', l.id);
            await DB.apagar('avaliacoes', av.id);
            App.ir('#/inicio');
          } }, 'Excluir avaliação')));
    }
  }

  App.registrar('avaliacao', tela);
})(this);
