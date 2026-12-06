/* Telas do plano de ação: lista (com totais e filtros) e a linha para preencher. */
(function (raiz) {
  'use strict';
  const { h } = U;

  const filtro = { situacao: 'pendentes', local: '', avaliacao: '' };

  const LISTAS = {
    origem: ['Auto-inspeção', 'Auditoria interna', 'Auditoria de cliente', 'Fiscalização MAPA', 'Reclamação', 'Outra'],
    abrangencia: ['Não', 'Sim - avaliar recolhimento', 'A avaliar'],
    categoria_causa: ['Método/procedimento', 'Mão de obra/treinamento', 'Material/fornecedor', 'Equipamento/manutenção', 'Ambiente/instalação', 'Medição/monitoramento', 'Documentação/registro'],
    status: ['Aberta', 'Em andamento', 'Concluída', 'Cancelada'],
    resultado: ['Eficaz', 'Não eficaz - reabrir'],
    solucionada: ['Sim', 'Não'],
  };

  // [campo, rótulo, tipo, dica]
  const GRUPOS = [
    ['Identificação', [['origem', 'Origem da constatação', 'lista'], ['data_constatacao', 'Data da constatação', 'data'], ['documento_vinculado', 'Documento vinculado (termo, auto de infração ou processo), se houver', 'texto']]],
    ['Problema', [['base_normativa', 'Base normativa', 'texto'], ['produto_lote_afetado', 'Produto, lote ou área afetada', 'texto'], ['abrangencia', 'Há impacto em produto já expedido?', 'lista']]],
    ['Análise', [['causa_raiz', 'Causa raiz', 'longo', 'Pergunte "por quê?" até 5 vezes.'], ['categoria_causa', 'Categoria da causa', 'lista']]],
    ['Ações', [['acao_imediata', 'Ação imediata / contenção', 'longo', 'Ex.: separar e identificar o lote; suspender o uso do insumo.'], ['acao_corretiva', 'Ação corretiva (elimina a causa)', 'longo'], ['acao_preventiva', 'Ação preventiva (evita repetir)', 'longo']]],
    ['Execução', [['responsavel', 'Responsável pela execução (nome e cargo)', 'texto'], ['setor', 'Setor do responsável', 'texto'], ['prazo', 'Prazo', 'data'], ['prazo_reprogramado', 'Novo prazo (só se reprogramar)', 'data'], ['justificativa_reprogramacao', 'Justificativa da reprogramação', 'texto'], ['recursos', 'Recursos necessários / custo estimado', 'texto'], ['status', 'Situação', 'lista'], ['andamento', '% de andamento', 'numero'], ['data_conclusao', 'Data de conclusão', 'data'], ['medida_adotada', 'Medida efetivamente adotada', 'longo']]],
    ['Verificação de eficácia', [['criterio_eficacia', 'Como saber se funcionou', 'texto', 'Ex.: 3 registros seguidos sem desvio; análise dentro do padrão.'], ['data_verificacao', 'Data da verificação', 'data'], ['verificador', 'Quem verificou', 'texto'], ['resultado', 'Resultado', 'lista'], ['solucionada', 'Não conformidade considerada solucionada?', 'lista']]],
    ['Observações', [['observacoes', 'Observações', 'longo']]],
  ];
  const ROTULO = Object.fromEntries(GRUPOS.flatMap(([, campos]) => campos.map(([c, r]) => [c, r])));
  const ehData = (c) => /^(data_|prazo)/.test(c);

  const selos = (item) => [item.rr ? h('span', { class: 'selo rr' }, 'RR - Crítico') : null, item.o ? h('span', { class: 'selo obr' }, 'Obrigatório') : null];
  const etiqueta = (s) => h('span', { class: 'situacao' + (s.atrasada ? ' atrasada' : s.alerta ? ' alerta-prazo' : '') },
    `${s.status}${s.prazo ? ' · prazo ' + U.data(s.prazo) : ''}${Plano.ENCERRADOS.includes(s.status) ? '' : ' · ' + Plano.textoPrazo(s)}`);

  const nomesLocais = (est, ids) => (ids || []).map((id) => (est.locais.find((l) => l.id === id) || {}).nome).filter(Boolean);

  function cartao({ l, item, resp, s, texto }, est) {
    return h('a', { class: 'cartao visita linha-plano' + (s.atrasada ? ' atrasada' : ''), href: '#/plano/' + l.id },
      h('div', null, h('strong', null, `${l.numero} · item ${l.item_n}`), ' ', ...selos(item)),
      h('div', null, texto),
      h('div', { class: 'dica' }, `Local: ${nomesLocais(est, resp.locais).join(', ') || 'Não informado'} · Responsável: ${l.responsavel || 'não definido'}`),
      h('div', null, etiqueta(s)));
  }

  async function lista(avaliacaoId) {
    if (avaliacaoId !== undefined) filtro.avaliacao = avaliacaoId === 'todas' ? '' : avaliacaoId;
    const est = (await DB.listar('estabelecimentos'))[0];
    const todas = await Plano.carregar();
    const daAv = todas.filter((x) => !filtro.avaliacao || x.av.id === filtro.avaliacao);
    const conta = (f) => daAv.filter(f).length;
    const filtros = {
      pendentes: ['Pendentes', (x) => !Plano.ENCERRADOS.includes(x.l.status)],
      atrasadas: ['Atrasadas', (x) => x.s.atrasada],
      abertas: ['Abertas', (x) => x.s.status === 'Aberta'],
      andamento: ['Em andamento', (x) => x.s.status === 'Em andamento'],
      concluidas: ['Concluídas', (x) => x.l.status === 'Concluída'],
      canceladas: ['Canceladas', (x) => x.l.status === 'Cancelada'],
      todas: ['Todas', () => true],
    };
    const idsLocais = new Set(daAv.flatMap((x) => x.resp.locais || []));
    const visiveis = daAv.filter(filtros[filtro.situacao][1]).filter((x) => !filtro.local || (x.resp.locais || []).includes(filtro.local));
    const proximas = daAv.filter((x) => x.s.alerta).length;
    const atrasadas = conta(filtros.atrasadas[1]);

    return h('div', { class: 'pagina estreita' },
      h('h1', null, 'Plano de ação'),
      filtro.avaliacao ? h('p', null, 'Mostrando uma avaliação. ', h('a', { href: '#/planos/todas' }, 'Ver todas')) : null,
      atrasadas || proximas ? h('div', { class: 'cartao alerta' },
        atrasadas ? h('p', null, `${atrasadas} ação(ões) atrasada(s). Planos não cumpridos podem virar não conformidade no item 3 do termo, que é RR.`) : null,
        proximas ? h('p', null, `${proximas} ação(ões) perto do prazo (7 dias; 14 nos itens RR).`) : null) : null,
      h('p', { class: 'dica' }, `Abertas: ${conta(filtros.abertas[1])} · Em andamento: ${conta(filtros.andamento[1])} · Concluídas: ${conta(filtros.concluidas[1])} · Atrasadas: ${atrasadas} · Solucionadas: ${conta((x) => x.l.solucionada === 'Sim')}`),
      h('div', { class: 'filtros' },
        h('label', { class: 'campo' }, h('span', null, 'Mostrar'),
          h('select', { onchange: (e) => { filtro.situacao = e.target.value; App.mostrar(); } },
            ...Object.entries(filtros).map(([k, [r]]) => h('option', { value: k, selected: filtro.situacao === k }, r)))),
        h('label', { class: 'campo' }, h('span', null, 'Local'),
          h('select', { onchange: (e) => { filtro.local = e.target.value; App.mostrar(); } },
            h('option', { value: '' }, 'Todos'),
            ...((est && est.locais) || []).filter((q) => idsLocais.has(q.id)).map((q) => h('option', { value: q.id, selected: filtro.local === q.id }, q.nome))))),
      visiveis.length ? h('div', { class: 'botoes' },
        ...[['Baixar Excel', 'xlsx'], ['Baixar CSV', 'csv']].map(([rotulo, ext]) => h('button', { type: 'button', class: 'btn secundario pequeno',
          onclick: () => Pdf.baixar(Planilha[ext](visiveis, est), `Plano de ação ${U.data(U.hoje()).replace(/\//g, '.')} Vita Pet.${ext}`) }, rotulo))) : null,
      visiveis.length ? h('div', { class: 'lista' }, ...visiveis.map((x) => cartao(x, est)))
        : h('p', { class: 'vazio' }, todas.length ? 'Nenhuma ação neste filtro.' : 'Nenhuma ação ainda. Elas aparecem quando você marca uma falha no checklist.'));
  }

  async function linha(id) {
    const x = (await Plano.carregar()).find((q) => q.l.id === id);
    if (!x) throw new Error('Linha do plano não encontrada.');
    const { l, av, item, resp, texto } = x;
    const est = (await DB.listar('estabelecimentos'))[0];
    const grau = Nota.grauDoItem(item, resp, App.dados.regras);
    const antes = {}; // valor do campo quando começou a ser editado (para o histórico)
    const salvar = () => DB.gravar('planos', l);
    const salvarDepois = U.debounce(salvar, 400);
    const situacaoEl = h('div');
    const avisos = h('div');
    const historico = h('ul', { class: 'historico' });
    const controles = {};

    function atualizar() {
      const s = Plano.situacao(l, item.rr, U.hoje());
      situacaoEl.replaceChildren(etiqueta(s));
      const msgs = [];
      if (x.l.sem_falha) msgs.push('Este item não está mais marcado como falha na avaliação.');
      if (l.origem === 'Fiscalização MAPA') msgs.push('Na fiscalização oficial, o plano de ação deve ser enviado ao MAPA em até 30 dias, pelo SEI. O app não envia nada.');
      if (l.abrangencia === 'Sim - avaliar recolhimento') msgs.push(`Revise o procedimento de rastreabilidade e recolhimento (item 41)${item.rr ? ': esta falha é em item RR' : ''}.`);
      if (l.prazo_reprogramado && !(l.justificativa_reprogramacao || '').trim()) msgs.push('Escreva a justificativa da reprogramação do prazo.');
      avisos.replaceChildren(...msgs.map((m) => h('p', { class: 'msg-erro' }, m)));
      historico.replaceChildren(...[...l.historico].reverse().map((q) => {
        const f = (v) => (ehData(q.campo) ? U.data(v) : v) || '(vazio)';
        return h('li', null, `${U.data(q.quando)} ${new Date(q.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} ${q.quem ? ' · ' + q.quem : ''} · ${ROTULO[q.campo] || q.campo}: ${f(q.de)} → ${f(q.para)}`);
      }));
    }

    function mudar(campo, valor) {
      l[campo] = valor;
      l.mexido = true;
      l.encerrado_pelo_item = false;
      if (campo === 'status' && valor === 'Concluída' && !l.data_conclusao) definir('data_conclusao', U.hoje());
      if (campo === 'resultado' && valor === 'Não eficaz - reabrir') {
        definir('status', 'Em andamento');
        definir('data_conclusao', '');
        definir('solucionada', 'Não');
      }
    }

    // Mudança feita pelo app (reabertura, data de conclusão): grava no histórico na hora.
    function definir(campo, valor) {
      if ((l[campo] || '') === valor) return;
      Plano.anotar(l, campo, l[campo], valor);
      l[campo] = valor;
      if (controles[campo]) controles[campo].value = valor;
    }

    // Histórico registra o campo quando a edição termina, não a cada letra.
    function concluirEdicao(campo) {
      if (antes[campo] === undefined) return;
      if ((antes[campo] || '') !== (l[campo] || '')) Plano.anotar(l, campo, antes[campo], l[campo]);
      delete antes[campo];
      salvar();
      atualizar();
    }

    function controle([campo, rotulo, tipo, dica]) {
      const entrada = (e) => {
        if (antes[campo] === undefined) antes[campo] = l[campo] || '';
        mudar(campo, e.target.value);
        salvarDepois();
      };
      const attrs = { oninput: entrada, onchange: (e) => { entrada(e); concluirEdicao(campo); } };
      let el;
      if (tipo === 'lista') {
        el = h('select', { onchange: attrs.onchange },
          campo === 'status' ? null : h('option', { value: '' }, 'Não informado'),
          ...LISTAS[campo].map((o) => h('option', { value: o }, o)));
      } else if (tipo === 'longo') el = h('textarea', { rows: 3, ...attrs });
      else el = h('input', { type: tipo === 'data' ? 'date' : tipo === 'numero' ? 'number' : 'text', min: tipo === 'numero' ? 0 : null, max: tipo === 'numero' ? 100 : null, ...attrs });
      el.value = l[campo] || '';
      controles[campo] = el;
      return h('label', { class: 'campo' }, h('span', null, rotulo), el, dica ? h('small', null, dica) : null);
    }

    const fotosItem = h('div');
    if (resp.fotos && resp.fotos.length) fotosItem.append(h('div', { class: 'rotulo' }, 'Evidência (fotos do item)'), Fotos.galeria(av.id, resp.fotos, false, () => {}, resp.marcas_fotos));

    const secoes = GRUPOS.map(([titulo, campos]) => h('div', { class: 'cartao' }, h('h3', null, titulo), ...campos.map(controle),
      titulo === 'Verificação de eficácia' ? [h('div', { class: 'rotulo' }, 'Comprovante da conclusão (fotos)'),
        Fotos.galeria(av.id, l.fotos_comprovante, true, () => { l.mexido = true; return salvar(); }, l.marcas_fotos || (l.marcas_fotos = {}))] : null));

    atualizar();
    return h('div', { class: 'pagina estreita' },
      h('h1', null, l.numero),
      h('div', { class: 'cartao destaque' },
        h('div', null, h('strong', null, `Item ${item.n} · seção ${item.secao}`), ' ', ...selos(item)),
        h('p', { class: 'dica' }, item.texto),
        h('div', { class: 'rotulo' }, 'Irregularidade constatada'),
        h('p', null, texto),
        h('p', { class: 'dica' }, `Local: ${nomesLocais(est, resp.locais).join(', ') || 'Não informado'} · Grau estimado: ${grau || 'não altera'}`),
        fotosItem,
        h('p', null, h('a', { href: `#/avaliacao/${av.id}/${item.secao}` }, `Alterar no checklist de ${U.data(av.data)}`)),
        situacaoEl, avisos),
      ...secoes,
      h('div', { class: 'cartao' }, h('h3', null, 'Histórico de alterações'), historico),
      h('p', { class: 'dica' }, 'Tudo é salvo sozinho.'),
      h('div', { class: 'botoes' }, h('a', { class: 'btn primario', href: '#/planos' }, 'Voltar ao plano')));
  }

  /* O item deixou de ter falha e a linha já estava preenchida: perguntar o que fazer. */
  function perguntar(l) {
    return new Promise((fim) => {
      const escolher = async (status) => {
        fundo.remove();
        if (status) {
          Plano.anotar(l, 'status', l.status, status);
          l.status = status;
          l.encerrado_pelo_item = true;
          if (status === 'Concluída' && !l.data_conclusao) l.data_conclusao = U.hoje();
          await DB.gravar('planos', l);
        }
        fim();
      };
      const fundo = h('div', { class: 'modal-fundo' }, h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
        h('h3', null, `O que fazer com o plano ${l.numero}?`),
        h('p', null, `O item ${l.item_n} deixou de ter falha, mas o plano já tem informações preenchidas. Ele não será apagado.`),
        h('div', { class: 'modal-botoes' },
          h('button', { class: 'btn primario', onclick: () => escolher('Concluída') }, 'Concluir'),
          h('button', { class: 'btn secundario', onclick: () => escolher('Cancelada') }, 'Cancelar o plano'),
          h('button', { class: 'btn secundario', onclick: () => escolher(null) }, 'Deixar como está'))));
      document.body.appendChild(fundo);
    });
  }

  App.registrar('planos', lista);
  App.registrar('plano', linha);
  raiz.PlanoTelas = { perguntar, cartao };
})(this);
