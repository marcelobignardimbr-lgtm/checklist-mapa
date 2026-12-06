/* Relatórios: descritivo (padrão), plano de ação no modelo do MAPA e termo com os 47 itens.
 * Uso interno. Nada é enviado ao MAPA. */
(function () {
  'use strict';
  const { h } = U;

  const DOCS = { descritivo: 'Relatório descritivo', mapa: 'Plano de ação (modelo do MAPA)', termo: 'Termo com os 47 itens' };
  const PADRAO = { modo: 'pontos', numero: true, pergunta: true, critico: true, plano: true, fichas: true, porLocal: false };
  const FICHA = [['origem', 'Origem'], ['data_constatacao', 'Constatação'], ['documento_vinculado', 'Documento vinculado'], ['base_normativa', 'Base normativa'],
    ['produto_lote_afetado', 'Produto/lote/área'], ['abrangencia', 'Impacto em produto expedido'], ['causa_raiz', 'Causa raiz'], ['categoria_causa', 'Categoria da causa'],
    ['acao_imediata', 'Ação imediata'], ['acao_corretiva', 'Ação corretiva'], ['acao_preventiva', 'Ação preventiva'], ['responsavel', 'Responsável'], ['setor', 'Setor'],
    ['prazo', 'Prazo'], ['prazo_reprogramado', 'Novo prazo'], ['justificativa_reprogramacao', 'Justificativa da reprogramação'], ['recursos', 'Recursos'], ['status', 'Situação'],
    ['andamento', '% de andamento'], ['data_conclusao', 'Conclusão'], ['medida_adotada', 'Medida adotada'], ['criterio_eficacia', 'Como saber se funcionou'],
    ['data_verificacao', 'Verificação'], ['verificador', 'Quem verificou'], ['resultado', 'Resultado'], ['solucionada', 'Solucionada'], ['observacoes', 'Observações']];
  const valor = (l, c) => (/^(data_|prazo)/.test(c) ? U.data(l[c]) : String(l[c] || ''));

  async function tela(avId, doc) {
    const av = await DB.obter('avaliacoes', avId);
    if (!av) throw new Error('Avaliação não encontrada.');
    const est = await DB.obter('estabelecimentos', av.estabelecimento_id);
    const { checklist } = App.dados;
    const tipo = DOCS[doc] ? doc : 'descritivo';
    const linhas = (await Plano.carregar()).filter((q) => q.av.id === av.id && q.l.status !== 'Cancelada');
    const rel = av.relatorio || (av.relatorio = { opcoes: {}, areas: {} });
    const op = { ...PADRAO, ...rel.opcoes };
    const salvar = () => DB.gravar('avaliacoes', av);
    const areas = Descritivo.areas(checklist, av.respostas, est.locais);
    const nomeArquivo = `${tipo === 'descritivo' ? 'Relatório' : tipo === 'mapa' ? 'Plano de ação' : 'Termo'} ${av.data.slice(8)}.${av.data.slice(5, 7)}.${av.data.slice(2, 4)} Vita Pet`;
    const nomesLocais = (ids) => (ids || []).map((id) => (est.locais.find((l) => l.id === id) || {}).nome).filter(Boolean).join(', ');

    const modoDe = (a) => (rel.areas[a.id] && rel.areas[a.id].modo) || op.modo;
    // Em "pontos" o número do item vai no selo, não no texto.
    const autoDe = (a) => Descritivo.textoDaArea(a, modoDe(a), modoDe(a) === 'pontos' ? { ...op, numero: false } : op);
    const textoDe = (a) => (rel.areas[a.id] && rel.areas[a.id].texto !== undefined ? rel.areas[a.id].texto : autoDe(a));

    /* ---------- barra e PDF ---------- */
    const info = h('span', { class: 'rel-info' });
    const paginas = h('div', { class: 'rel-paginas' });
    let pdf = null, versao = 0;
    const podeEnviar = !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] }));
    const preparar = h('button', { class: 'btn ouro', onclick: async () => {
      preparar.disabled = true;
      const minha = versao;
      try {
        await imagensProntas();
        const blob = await Pdf.gerar([...paginas.querySelectorAll('.rel-pag')], nomeArquivo, (i, t) => { info.textContent = `Montando o PDF: página ${i + 1} de ${t}…`; });
        if (minha !== versao) return; // mudou enquanto montava
        pdf = blob;
        info.textContent = `PDF pronto (${Math.round(blob.size / 1024)} KB).`;
        salvarPdf.hidden = false;
        enviar.hidden = !podeEnviar;
        preparar.hidden = true;
      } catch (e) { console.error(e); info.textContent = 'Não foi possível: ' + (e.message || e); }
      finally { preparar.disabled = false; }
    } }, 'Preparar PDF');
    const salvarPdf = h('button', { class: 'btn ouro', hidden: true, onclick: () => { Pdf.baixar(pdf, nomeArquivo + '.pdf'); U.aviso('PDF salvo na pasta Downloads.'); } }, 'Salvar PDF');
    const enviar = h('button', { class: 'btn primario', hidden: true, onclick: async () => {
      try { await navigator.share({ files: [new File([pdf], nomeArquivo + '.pdf', { type: 'application/pdf' })], title: nomeArquivo }); }
      catch (e) { if (e.name !== 'AbortError') U.aviso('O aparelho não abriu o envio. Salve o PDF e anexe.', 'erro'); }
    } }, 'Enviar');
    const barra = h('div', { class: 'rel-barra' },
      h('a', { class: 'btn secundario', href: `#/avaliacao/${av.id}/${App.previa && App.previa.av === av.id ? App.previa.secao : 'resumo'}` }, '◀ Voltar'), preparar, salvarPdf, enviar, info);

    async function imagensProntas() {
      for (let i = 0; i < 80 && paginas.querySelector('.rel-foto[data-esperando]'); i++) await new Promise((ok) => setTimeout(ok, 250));
      await Promise.all([...paginas.querySelectorAll('img')].map((img) => (img.decode ? img.decode().catch(() => {}) : null)));
    }

    /* ---------- peças ---------- */
    const p = (classe, ...f) => h('p', { class: classe }, ...f);
    const td = (conteudo, classe) => h('td', { class: classe || null }, conteudo);
    const tr = (...c) => h('tr', null, ...c);
    const th = (...t) => h('tr', null, ...t.map((x) => h('th', null, x)));

    function foto(id, legenda) {
      const caixa = h('div', { class: 'rel-foto', 'data-esperando': '1' });
      Fotos.endereco(id).then((u) => {
        caixa.removeAttribute('data-esperando');
        if (!u) { caixa.append(h('span', null, 'Foto não disponível')); return; }
        // Atrás, a mesma foto desfocada preenche as sobras, sem cortar a foto da frente.
        if (legenda === null) caixa.append(h('img', { class: 'fundo', src: u, alt: '' }));
        caixa.append(h('img', { class: 'inteira', src: u, alt: 'Foto' }));
      });
      return legenda === null ? caixa : h('figure', { class: 'rel-fig' }, caixa, h('figcaption', null, legenda));
    }

    /* Formato do relatório de auditoria: cada problema com as suas fotos logo abaixo e um traço no fim. */
    // Letra da seção + número do item (B9, C10; nas seções com ponto, F.1-19).
    const secaoDe = new Map(checklist.secoes.flatMap((s) => s.itens.map((i) => [i.n, s.id])));
    const textoItem = new Map(checklist.secoes.flatMap((s) => s.itens.map((i) => [i.n, i.texto])));
    const rotuloItem = (n) => { const s = secaoDe.get(n) || ''; return s + (s.includes('.') ? '-' : '') + n; };

    function pontos(pg, a) {
      const linhasTexto = textoDe(a).split('\n').map((t) => t.trim()).filter(Boolean);
      // Texto editado com outra quantidade de linhas: não dá para saber de quem é cada foto, então vão no fim da área.
      const casam = linhasTexto.length === a.problemas.length;
      const lista = linhasTexto.map((t, k) => ({ t, q: casam ? a.problemas[k] : null }));
      const soltas = casam ? [] : a.problemas.flatMap((q) => q.fotos);
      const nome = a.nome.toLocaleUpperCase('pt-BR');
      lista.forEach(({ t, q }, k) => {
        const selo = op.numero && q ? [...q.itens].sort((x, y) => x - y).map(rotuloItem).join(', ') : '•';
        // A pergunta do checklist fica acima do texto do problema (só neste relatório; com 2 ou mais itens, cada uma leva o seu marcador).
        const nums = q ? [...q.itens].sort((x, y) => x - y) : [];
        const perguntas = op.pergunta && nums.length
          ? h('div', { class: 'rel-pergunta' }, ...nums.map((n) => h('div', null, (nums.length > 1 ? rotuloItem(n) + ': ' : '') + (textoItem.get(n) || ''))))
          : null;
        const linha = h('div', { class: 'rel-linha-desc' }, h('div', { class: 'rel-num' }, selo), h('div', { class: 'rel-desc' }, perguntas, t));
        const ids = q ? q.fotos : k === lista.length - 1 ? soltas : [];
        const porFileira = Math.min(ids.length, 3);
        const fileiras = [];
        for (let i = 0; i < ids.length; i += porFileira)
          fileiras.push(h('div', { class: `rel-fotos n${porFileira}` }, ...ids.slice(i, i + porFileira).map((f) => foto(f, null))));
        // Texto e até 2 fileiras ficam na mesma página; com mais, a página pode quebrar entre fileiras.
        const juntas = fileiras.length <= 2 ? fileiras.length : 1;
        const pecas = [[linha, ...fileiras.slice(0, juntas)], ...fileiras.slice(juntas).map((f) => [f])];
        pecas[pecas.length - 1].push(h('div', { class: 'rel-fim' }));
        pecas.forEach((nos, i) => {
          const primeira = k === 0 && i === 0;
          const novaPagina = pg.add(primeira ? h('h3', { class: 'rel-area' }, nome) : null, ...nos);
          if (novaPagina && !primeira) pg.continuacao(h('h3', { class: 'rel-area' }, nome + ' (continuação)'));
        });
      });
    }
    const curta = (t) => (t.length > 60 ? t.slice(0, 57).trim() + '…' : t);

    function identificacao(campos) {
      return h('table', { class: 'rel-tab ident' }, h('tbody', null, ...campos.map(([r, v]) => tr(h('th', null, r), td(v || '—')))));
    }

    /* ---------- relatório descritivo ---------- */
    function descritivo(pg) {
      pg.add(h('h1', { class: 'rel-titulo' }, 'Relatório de não conformidades'),
        identificacao([['Estabelecimento', est.ident['Denominação do interessado']], ['Nº Registro', est.ident['Nº Registro']], ['CNPJ', est.ident['CNPJ/CPF']],
          ['Endereço', [est.ident['Endereço'], est.ident['Município/UF']].filter(Boolean).join(' - ')], ['Data', U.data(av.data)],
          ['Responsável técnico', [est.rt.nome, est.rt.inscricao].filter(Boolean).join(' - ')]]));
      if (!areas.length) { pg.add(p('rel-texto', 'Não foram registradas não conformidades nesta avaliação.')); pg.add(Assinaturas.noRelatorio(av, est)); return; }
      for (const a of areas) {
        const modo = modoDe(a);
        if (modo === 'pontos') { pontos(pg, a); continue; }
        const partes = Paginas.pedacos(textoDe(a));
        const titulo = h('h3', { class: 'rel-area' }, a.nome.toLocaleUpperCase('pt-BR'));
        const bloco = (t) => p('rel-texto' + (modo === 'lista' ? ' topico' : ''), t);
        if (modo === 'lista' && !(rel.areas[a.id] && rel.areas[a.id].texto !== undefined)) {
          // Em tópicos (sem edição), cada foto fica logo abaixo do seu problema.
          a.problemas.forEach((q, k) => {
            pg.add(k === 0 ? titulo : null, bloco(Descritivo.comMarcas(q, op)));
            for (let i = 0; i < q.fotos.length; i += 3) pg.add(h('div', { class: 'rel-fileira' }, ...q.fotos.slice(i, i + 3).map((f) => foto(f, curta(q.texto)))));
          });
          continue;
        }
        partes.forEach((t, k) => pg.add(k === 0 ? titulo : null, bloco(t)));
        const fotos = a.problemas.flatMap((q) => q.fotos.map((f) => [f, curta(q.texto)]));
        for (let i = 0; i < fotos.length; i += 3) pg.add(h('div', { class: 'rel-fileira' }, ...fotos.slice(i, i + 3).map(([f, t]) => foto(f, t))));
      }
      if (op.plano && linhas.length) plano(pg);
      pg.add(Assinaturas.noRelatorio(av, est));
    }

    function plano(pg) {
      const conta = (f) => linhas.filter(f).length;
      const titulo = h('h2', { class: 'rel-t' }, 'Plano de ação (uso interno)');
      const totais = p('rel-menor', `Abertas: ${conta((q) => q.s.status === 'Aberta')} · Em andamento: ${conta((q) => q.s.status === 'Em andamento')} · Concluídas: ${conta((q) => q.s.status === 'Concluída')} · Atrasadas: ${conta((q) => q.s.atrasada)} · Solucionadas: ${conta((q) => q.l.solucionada === 'Sim')}`);
      const cab = th('Item', 'Não conformidade', 'Ação imediata', 'Ação corretiva', 'Responsável', 'Prazo', 'Situação', 'Medida adotada', 'Solu­cio­nada');
      const linha = (q) => tr(td(String(q.l.item_n)), td(q.texto), td(q.l.acao_imediata || ''), td(q.l.acao_corretiva || ''), td(q.l.responsavel || ''),
        td(U.data(q.s.prazo)), td(q.s.status), td(q.l.medida_adotada || ''), td(q.l.solucionada === 'Sim' ? 'S' : 'N'));
      pg.add(titulo, totais);
      if (op.porLocal) {
        const grupos = [...est.locais.map((l) => [l.nome, linhas.filter((q) => (q.resp.locais || []).includes(l.id))]),
          ['Local não informado', linhas.filter((q) => !(q.resp.locais || []).length)]];
        for (const [nome, qs] of grupos) if (qs.length) pg.tabela('plano', cab, qs.map(linha), h('h3', { class: 'rel-area' }, nome.toLocaleUpperCase('pt-BR')));
      } else pg.tabela('plano', cab, linhas.map(linha));
      if (!op.fichas) return;
      pg.add(h('h2', { class: 'rel-t' }, 'Detalhes de cada ação'));
      for (const q of linhas) {
        const campos = [['Requisito', q.item.texto], ['RR / Obrigatório', `${q.item.rr ? 'Sim' : 'Não'} / ${q.item.o ? 'Sim' : 'Não'}`],
          ['Grau regulatório estimado', String(Nota.grauDoItem(q.item, q.resp, App.dados.regras) || 'não altera')],
          ['Local', nomesLocais(q.resp.locais) || 'Não informado'], ['Irregularidade', q.texto],
          ...FICHA.filter(([c]) => q.l[c]).map(([c, r]) => [r, valor(q.l, c)])];
        campos.forEach(([r, v], k) => Paginas.pedacos(v).forEach((t, i) => pg.add(
          k === 0 && i === 0 ? h('h3', { class: 'rel-area' }, `${q.l.numero} · ITEM ${q.l.item_n}`) : null,
          h('div', { class: 'rel-campo' }, h('b', null, i ? '' : r), h('span', null, t)))));
        const comprovantes = q.l.fotos_comprovante || [];
        for (let i = 0; i < comprovantes.length; i += 3) pg.add(h('div', { class: 'rel-fileira' }, ...comprovantes.slice(i, i + 3).map((f) => foto(f, 'Comprovante'))));
      }
    }

    /* ---------- plano de ação no modelo do MAPA ---------- */
    function modeloMapa(pg) {
      pg.add(h('h1', { class: 'rel-titulo' }, `Plano de Ação – DATA: ${U.data(U.hoje())}`),
        p('rel-texto', 'REFERENTE AO TERMO DE FISCALIZAÇÃO - AUTOCONTROLES Nº ............./............../..............'),
        p('rel-texto', h('b', null, 'MÓDULO I – AUTOCONTROLES')),
        identificacao([['Denominação do interessado', est.ident['Denominação do interessado']], ['Nº do Registro', est.ident['Nº Registro']],
          ['Endereço', est.ident['Endereço']], ['Município/UF', est.ident['Município/UF']], ['Nº Processo SEI', est.ident['Nº Processo SEI']]]));
      const corpo = [];
      for (const s of checklist.secoes.filter((x) => !x.id.includes('.'))) {
        const qs = linhas.filter((q) => q.item.secao.split('.')[0] === s.id).sort((a, b) => a.l.item_n - b.l.item_n);
        corpo.push(h('tr', { class: 'sec' }, h('td', { colspan: 5 }, `${s.id}. ${s.titulo.toLocaleUpperCase('pt-BR')}`)));
        if (!qs.length) corpo.push(tr(td(''), td('—'), td(''), td(''), td('')));
        for (const q of qs) corpo.push(tr(td(String(q.l.item_n)), td(q.texto),
          td([q.l.acao_imediata, q.l.acao_corretiva, q.l.acao_preventiva].filter(Boolean).join(' ')),
          td(U.data(q.s.prazo)), td(q.l.medida_adotada ? `${q.l.medida_adotada}${q.l.data_conclusao ? ` (${U.data(q.l.data_conclusao)})` : ''}` : '')));
      }
      pg.tabela('mapa', th('Item', 'Não conformidade', 'Medida corretiva proposta', 'Data proposta de realização', 'Medida corretiva já realizada (anexar comprovante)'), corpo);
      pg.add(Assinaturas.noRelatorio(av, est, true));
    }

    /* ---------- termo com os 47 itens ---------- */
    function termo(pg) {
      pg.add(h('h1', { class: 'rel-titulo' }, 'Termo de Fiscalização de Autocontroles – Módulo I'),
        p('rel-aviso', 'Auto-inspeção interna no desenho do termo. Não é termo lavrado pela fiscalização.'),
        identificacao(Object.entries({ 'Denominação do interessado': '', 'Nº Registro': '', 'Endereço': '', 'Município/UF': '', 'CNPJ/CPF': '', 'CEP': '', 'Telefone': '', 'E-mail': '', 'Coordenada geográfica': '', 'Nº Processo SEI': '' })
          .map(([k]) => [k, est.ident[k]]).concat([['Data', U.data(av.data)]])));
      for (const s of checklist.secoes) {
        const g = s.id === 'G';
        const marca = (x, op2) => td(x && x.r === op2 ? 'X' : '', 'marca');
        const corpo = s.itens.map((i) => {
          const x = av.respostas[i.n];
          return tr(td(`${i.n}.`), td(i.o ? 'O' : '', 'marca'), td(`${i.texto}${i.rr ? ' (RR)' : ''}`),
            marca(x, g ? 'SIM' : 'C'), marca(x, g ? 'NAO' : 'NC'), marca(x, 'NA'));
        });
        pg.tabela('termo', th('', '', `${s.id}. ${s.titulo.toLocaleUpperCase('pt-BR')}`, g ? 'SIM' : 'C', g ? 'NÃO' : 'NC', 'NA'), corpo);
        const auto = s.itens.filter((i) => Nota.temFalha(i, av.respostas[i.n])).map((i) => (av.respostas[i.n].obs || '').trim() || i.constatacao_modelo).join('\n');
        const nc = av.nc_texto[s.id] !== undefined ? av.nc_texto[s.id] : auto;
        const partes = Paginas.pedacos(nc);
        if (!partes.length) pg.add(p('rel-menor', 'Não conformidades:'));
        partes.forEach((t, k) => pg.add(k === 0 ? p('rel-menor', 'Não conformidades:') : null, p('rel-menor forte', t)));
      }
      pg.add(h('h3', { class: 'rel-area' }, 'H. COMENTÁRIOS GERAIS'));
      Paginas.pedacos(av.comentarios || '—').forEach((t) => pg.add(p('rel-texto', t)));
      const escolhida = av.conclusao === null ? Nota.calcular(checklist, av.respostas, App.dados.regras).conclusao : av.conclusao;
      pg.add(h('h3', { class: 'rel-area' }, 'I. CONCLUSÃO SOBRE AS BOAS PRÁTICAS DE FABRICAÇÃO E ELEMENTOS DE CONTROLE'),
        ...checklist.conclusao.opcoes.map((t, k) => p('rel-texto', `(${escolhida === k ? ' X ' : '   '}) ${t}`)));
      pg.add(p('rel-texto', 'Local e data:'), Assinaturas.noRelatorio(av, est));
    }

    /* ---------- desenhar a prévia ---------- */
    let ajustar = () => {};
    function desenhar() {
      versao++;
      pdf = null;
      preparar.hidden = false;
      salvarPdf.hidden = enviar.hidden = true;
      const medir = h('div', { class: 'rel-medir', 'aria-hidden': 'true' });
      document.body.append(medir);
      const pg = Paginas.criar(medir, `Vita Pet · ${U.data(av.data)}`);
      (tipo === 'mapa' ? modeloMapa : tipo === 'termo' ? termo : descritivo)(pg);
      const todas = pg.numerar();
      paginas.replaceChildren(...todas);
      medir.remove();
      info.textContent = `${todas.length} ${todas.length === 1 ? 'página' : 'páginas'}. Confira a prévia e toque em "Preparar PDF".`;
      ajustar();
    }
    const redesenhar = U.debounce(() => { if (paginas.isConnected) desenhar(); }, 600);

    /* ---------- opções e edição dos textos ---------- */
    const editor = h('div', { class: 'rel-editor' });
    function marcador(chave, rotulo) {
      return h('label', { class: 'opcao' }, h('input', { type: 'checkbox', checked: op[chave], onchange: (e) => { op[chave] = rel.opcoes[chave] = e.target.checked; salvar(); desenharEditor(); desenhar(); } }), ' ' + rotulo);
    }
    const seletorModo = (atual, aoMudar) => h('select', { onchange: (e) => aoMudar(e.target.value) },
      h('option', { value: 'pontos', selected: atual === 'pontos' }, 'Cada problema com suas fotos'),
      h('option', { value: 'paragrafo', selected: atual === 'paragrafo' }, 'Parágrafo corrido'),
      h('option', { value: 'lista', selected: atual === 'lista' }, 'Em tópicos'));

    async function copiar(lista) {
      const texto = Descritivo.pacote(lista);
      try { await navigator.clipboard.writeText(texto); U.aviso('Copiado. Cole no Claude e depois cole a resposta no texto da área.'); }
      catch (e) {
        const caixa = h('textarea', { rows: 10, value: texto });
        const fundo = h('div', { class: 'modal-fundo' }, h('div', { class: 'modal' }, h('h3', null, 'Copie o texto abaixo'), caixa,
          h('div', { class: 'modal-botoes' }, h('button', { class: 'btn primario', onclick: () => fundo.remove() }, 'Fechar'))));
        document.body.appendChild(fundo);
        caixa.select();
      }
    }

    function cartaoArea(a) {
      const guardado = () => rel.areas[a.id] || (rel.areas[a.id] = {});
      const editado = rel.areas[a.id] && rel.areas[a.id].texto !== undefined;
      const mudou = editado && rel.areas[a.id].base !== autoDe(a);
      const refazer = h('button', { type: 'button', class: 'link pequeno', hidden: !editado, onclick: () => { delete guardado().texto; salvar(); desenharEditor(); desenhar(); } }, 'Voltar ao texto automático');
      const area = h('textarea', { rows: 4, value: textoDe(a), 'aria-label': 'Texto de ' + a.nome, oninput: (e) => {
        const g = guardado();
        if (g.texto === undefined) g.base = autoDe(a);
        g.texto = e.target.value;
        refazer.hidden = false;
        salvar();
        redesenhar();
      } });
      return h('div', { class: 'cartao' }, h('h3', null, a.nome),
        mudou ? h('p', { class: 'msg-erro' }, 'O checklist mudou depois que você editou este texto. Confira, ou volte ao texto automático.') : null,
        seletorModo(modoDe(a), (v) => { guardado().modo = v; delete guardado().texto; salvar(); desenharEditor(); desenhar(); }),
        modoDe(a) === 'pontos' ? h('p', { class: 'dica' }, 'Uma linha para cada problema. Se mudar a quantidade de linhas, as fotos vão para o fim da área.') : null,
        area,
        h('div', { class: 'botoes' }, h('button', { type: 'button', class: 'btn secundario pequeno', onclick: () => copiar([a]) }, 'Copiar para o Claude'), refazer));
    }

    function desenharEditor() {
      const links = h('div', { class: 'botoes' }, ...Object.entries(DOCS).map(([k, t]) =>
        h('a', { class: 'btn pequeno ' + (k === tipo ? 'primario' : 'secundario'), href: `#/relatorio/${av.id}/${k}` }, t)));
      if (tipo !== 'descritivo') {
        editor.replaceChildren(links, h('p', { class: 'dica' }, tipo === 'mapa'
          ? 'Usa o que está preenchido no plano de ação. Linhas canceladas ficam de fora. O app não envia nada ao MAPA.'
          : 'Item não avaliado sai em branco.'));
        return;
      }
      editor.replaceChildren(...[links,
        h('div', { class: 'cartao' },
          h('label', { class: 'campo' }, h('span', null, 'Texto de todas as áreas'), seletorModo(op.modo, (v) => {
            op.modo = rel.opcoes.modo = v;
            for (const g of Object.values(rel.areas)) { delete g.modo; delete g.texto; }
            salvar(); desenharEditor(); desenhar();
          })),
          marcador('critico', 'Marcar o que é crítico (RR)'), marcador('numero', 'Mostrar o número do item'), marcador('pergunta', 'Mostrar a pergunta do item'),
          marcador('plano', 'Plano de ação no fim'), op.plano ? [marcador('fichas', 'Incluir os detalhes de cada ação'), marcador('porLocal', 'Separar o plano por local')] : null,
          areas.length > 1 ? h('p', null, h('button', { type: 'button', class: 'btn secundario pequeno', onclick: () => copiar(areas) }, 'Copiar todas as áreas para o Claude')) : null),
        areas.length ? h('p', { class: 'dica' }, 'Você pode reescrever os textos abaixo. O checklist não muda.') : null,
        ...areas.map(cartaoArea)].filter(Boolean));
    }

    desenharEditor();
    const elemento = h('div', { class: 'rel' }, barra, editor, paginas);

    // Tela no modo relatório (fundo cinza, páginas em escala) até sair da rota.
    // clientWidth: no celular, window.innerWidth cresce quando a página passa da tela e corta o relatório.
    const escala = () => { paginas.style.zoom = Math.min(1, (document.documentElement.clientWidth - 24) / 794); };
    const sair = () => {
      document.body.classList.remove('modo-relatorio');
      window.removeEventListener('resize', escala);
      window.removeEventListener('hashchange', sair);
    };
    // Depois que a tela entrar no lugar.
    setTimeout(() => {
      if (!elemento.isConnected) return;
      document.body.classList.add('modo-relatorio');
      window.addEventListener('resize', escala);
      window.addEventListener('hashchange', sair);
      ajustar = escala;
      desenhar();
      // Veio pelo botão de prévia: já mostra as páginas, abaixo das opções.
      if (App.previa && App.previa.av === av.id && App.previa.rolar) {
        App.previa.rolar = false;
        const topo = paginas.getBoundingClientRect().top + window.scrollY - barra.offsetHeight - (document.getElementById('topo').offsetHeight || 0) - 8;
        window.scrollTo(0, topo);
      }
    });
    return elemento;
  }

  App.registrar('relatorio', tela);
})();
