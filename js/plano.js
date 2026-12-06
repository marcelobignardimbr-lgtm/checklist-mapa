/* Plano de ação: regras (sem telas). Uso interno; nada é enviado ao MAPA.
 * Cada linha é ligada a um item de uma avaliação (id = avaliação + ":" + item).
 * O que vem do checklist (requisito, RR, O, irregularidade, locais, fotos) é lido da avaliação,
 * para nunca ficar diferente dela. A linha guarda só o que é preenchido no plano. */
(function (raiz) {
  'use strict';

  const ENCERRADOS = ['Concluída', 'Cancelada'];

  function somarDias(iso, dias) {
    const [a, m, d] = iso.split('-').map(Number);
    const x = new Date(a, m - 1, d + dias);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  }

  const diasEntre = (de, ate) => Math.round((Date.parse(ate + 'T00:00:00Z') - Date.parse(de + 'T00:00:00Z')) / 86400000);

  const prazoValendo = (l) => l.prazo_reprogramado || l.prazo || '';

  /* status mostrado (com "Atrasada" automático), dias até o prazo e se é hora de alertar */
  function situacao(l, rr, hoje) {
    const prazo = prazoValendo(l);
    const encerrada = ENCERRADOS.includes(l.status);
    const dias = prazo ? diasEntre(hoje, prazo) : null;
    const atrasada = !encerrada && dias !== null && dias < 0;
    const alerta = !encerrada && !atrasada && dias !== null && dias <= (rr ? 14 : 7);
    return { status: atrasada ? 'Atrasada' : l.status, prazo, dias, atrasada, alerta };
  }

  function textoPrazo(s) {
    if (s.dias === null) return 'sem prazo';
    if (s.atrasada) return `atrasada há ${-s.dias} dia(s)`;
    if (s.dias === 0) return 'vence hoje';
    return s.dias > 0 ? `faltam ${s.dias} dia(s)` : '';
  }

  function nova(av, item, numero, sugestoes) {
    const s = sugestoes[item.secao] || {};
    return {
      id: `${av.id}:${item.n}`, avaliacao_id: av.id, item_n: item.n, numero,
      origem: 'Auto-inspeção', data_constatacao: av.data, prazo: somarDias(av.data, 30), status: 'Aberta',
      base_normativa: s.base_normativa || '', acao_corretiva: s.acao_corretiva || '',
      fotos_comprovante: [], historico: [], mexido: false, encerrado_pelo_item: false,
    };
  }

  const proximoNumero = (linhas, ano) => {
    const maior = linhas.map((l) => new RegExp(`^PA-${ano}-(\\d+)$`).exec(l.numero)).reduce((m, r) => (r ? Math.max(m, +r[1]) : m), 0);
    return `PA-${ano}-${String(maior + 1).padStart(3, '0')}`;
  };

  function anotar(l, campo, de, para) {
    const s = raiz.Dados && raiz.Dados.sessao();
    l.historico.push({ quando: new Date().toISOString(), campo, de: de || '', para: para || '', ...(s ? { quem: s.nome } : {}) });
  }

  /* Deixa as linhas iguais às falhas da avaliação. Nunca apaga.
   * Devolve as linhas já preenchidas cujo item deixou de ter falha (para perguntar o que fazer). */
  async function sincronizarAgora(av) {
    const { checklist, regras } = App.dados;
    const todas = await DB.listar('planos');
    const porId = new Map(todas.map((l) => [l.id, l]));
    const perguntar = [];
    for (const item of Nota.itensDe(checklist)) {
      const id = `${av.id}:${item.n}`;
      let l = porId.get(id);
      const falha = Nota.temFalha(item, av.respostas[item.n]);
      if (falha && !l) {
        l = nova(av, item, proximoNumero(todas, av.data.slice(0, 4)), regras.sugestoes_plano);
        todas.push(l);
        await DB.gravar('planos', l);
      } else if (falha && l.encerrado_pelo_item) {
        anotar(l, 'Status', l.status, 'Aberta (item voltou a ter falha)');
        l.status = 'Aberta';
        l.encerrado_pelo_item = false;
        l.sem_falha = false;
        await DB.gravar('planos', l);
      } else if (falha && l.sem_falha) {
        l.sem_falha = false;
        await DB.gravar('planos', l);
      } else if (!falha && l && !l.sem_falha) {
        l.sem_falha = true;
        if (!ENCERRADOS.includes(l.status)) {
          if (l.mexido) perguntar.push(l);
          else {
            // Nada foi preenchido (por exemplo, toque errado): cancela, sem apagar.
            anotar(l, 'Status', l.status, 'Cancelada (item deixou de ter falha)');
            l.status = 'Cancelada';
            l.encerrado_pelo_item = true;
          }
        }
        await DB.gravar('planos', l);
      }
    }
    return perguntar;
  }

  // Uma de cada vez, para dois toques seguidos não repetirem o número do plano.
  let fila = Promise.resolve();
  function sincronizar(av) {
    const vez = fila.then(() => sincronizarAgora(av));
    fila = vez.catch((e) => console.error(e));
    return vez;
  }

  /* Linhas junto com o item e a resposta, na ordem: RR, obrigatórios, demais; dentro, por prazo. */
  async function carregar() {
    const avs = await DB.listar('avaliacoes');
    for (const av of avs) await sincronizar(av);
    const porAv = new Map(avs.map((a) => [a.id, a]));
    const itens = new Map(Nota.itensDe(App.dados.checklist).map((i) => [i.n, i]));
    const hoje = U.hoje();
    const peso = (i) => (i.rr ? 0 : i.o ? 1 : 2);
    return (await DB.listar('planos')).filter((l) => porAv.has(l.avaliacao_id)).map((l) => {
      const av = porAv.get(l.avaliacao_id);
      const item = itens.get(l.item_n);
      const resp = av.respostas[l.item_n] || {};
      return { l, av, item, resp, s: situacao(l, item.rr, hoje), texto: (resp.obs || '').trim() || item.constatacao_modelo };
    }).sort((a, b) => peso(a.item) - peso(b.item) || (a.s.prazo || '9999').localeCompare(b.s.prazo || '9999') || a.l.numero.localeCompare(b.l.numero));
  }

  raiz.Plano = { somarDias, situacao, textoPrazo, prazoValendo, proximoNumero, anotar, sincronizar, carregar, ENCERRADOS };
})(this);
