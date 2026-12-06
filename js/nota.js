/* Nota sugerida (funções puras). É uma SIMULAÇÃO interna, nunca o resultado oficial do MAPA.
 * respostas: { "6": { r: 'C'|'NC'|'NA'|'SIM'|'NAO', grave: true|false } }  (sem r = não avaliado) */
(function (raiz) {
  'use strict';

  const FAIXAS = [[90, 'Conforme'], [70, 'Atenção'], [40, 'Risco alto de autuação'], [0, 'Crítico']];

  const itensDe = (checklist) => checklist.secoes.flatMap((s) => s.itens.map((i) => ({ ...i, secao: s.id })));
  const temFalha = (item, resp) => !!resp && resp.r === item.falha;

  /* Grau do item que falhou. Nos itens com pergunta extra, "sim" dá o grau cheio (6, 9, 10 e 22);
   * sem o "sim" vale grau_sem (1 no item 22; nos outros, nenhum). */
  function grauDoItem(item, resp, regras) {
    if (!item.pergunta_grau) return regras.graus[item.n] || 0;
    return resp.grave === true ? item.grau_sim || regras.graus[item.n] || 0 : item.grau_sem || 0;
  }

  function desconto(item, grau, regras) {
    const p = regras.pesos;
    if (item.rr) return grau === 2 ? p.rr_grau2 : p.rr_outros;
    return item.o ? p.obrigatorio : p.demais;
  }

  /* conclusao: posição na lista de conclusões do termo (0, 1 ou 2) ou null se nada foi avaliado. */
  function calcular(checklist, respostas, regras) {
    const falhas = [];
    const perguntasAbertas = [];
    let avaliados = 0, naoAvaliados = 0, naoAplicaveis = 0, rrAvaliados = 0, indice = 100, grau = 0;
    for (const item of itensDe(checklist)) {
      const resp = respostas[item.n];
      if (!resp || !resp.r) { naoAvaliados++; continue; }
      if (resp.r === 'NA') { naoAplicaveis++; continue; }
      avaliados++;
      if (item.rr) rrAvaliados++;
      if (!temFalha(item, resp)) continue;
      const g = grauDoItem(item, resp, regras);
      if (item.pergunta_grau && resp.grave === undefined) perguntasAbertas.push(item.n);
      falhas.push(item);
      grau = Math.max(grau, g);
      indice -= desconto(item, g, regras);
    }
    indice = Math.max(0, indice);

    const falhasRR = falhas.filter((i) => i.rr);
    const grave = falhas.some((i) => i.n >= 43 && i.n <= 46);
    let faixa = FAIXAS.find(([min]) => indice >= min)[1];
    let limitada = false;
    if (grave) { grau = 2; faixa = 'Crítico'; }
    else if ((falhasRR.length || grau === 2) && faixa === 'Conforme') { faixa = 'Atenção'; limitada = true; }

    const conclusao = !avaliados ? null : falhasRR.length ? 2 : falhas.length ? 1 : 0;

    return { avaliados, naoAvaliados, naoAplicaveis, rrAvaliados, falhas, falhasRR, indice, faixa, limitada, grave, grau, conclusao, perguntasAbertas };
  }

  raiz.Nota = { calcular, grauDoItem, itensDe, temFalha };
})(this);
