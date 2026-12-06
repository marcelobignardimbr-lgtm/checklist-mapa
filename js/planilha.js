/* Plano de ação para o Excel: arquivo .xlsx (montado aqui, sem biblioteca) e .csv. */
(function (raiz) {
  'use strict';

  // [título da coluna, largura, valor]
  function colunas(est) {
    const d = (v) => U.data(v);
    const campo = (titulo, chave, largura = 24) => [titulo, largura, (q) => q.l[chave] || ''];
    const data = (titulo, chave) => [titulo, 13, (q) => d(q.l[chave])];
    return [
      campo('Nº do plano', 'numero', 14), ['Item do termo', 8, (q) => q.l.item_n], ['Seção', 8, (q) => q.item.secao],
      ['Requisito', 50, (q) => q.item.texto], ['RR', 6, (q) => (q.item.rr ? 'Sim' : 'Não')], ['Obrigatório', 10, (q) => (q.item.o ? 'Sim' : 'Não')],
      ['Grau regulatório estimado', 12, (q) => Nota.grauDoItem(q.item, q.resp, App.dados.regras) || 'não altera'],
      campo('Origem da constatação', 'origem', 18), data('Data da constatação', 'data_constatacao'), campo('Documento vinculado', 'documento_vinculado'),
      ['Local da fábrica', 24, (q) => (q.resp.locais || []).map((id) => (est.locais.find((l) => l.id === id) || {}).nome).filter(Boolean).join(', ') || 'Não informado'],
      ['Irregularidade constatada', 50, (q) => q.texto], ['Fotos', 7, (q) => (q.resp.fotos || []).length],
      campo('Base normativa', 'base_normativa'), campo('Produto/lote/área afetada', 'produto_lote_afetado'), campo('Impacto em produto expedido', 'abrangencia'),
      campo('Causa raiz', 'causa_raiz', 36), campo('Categoria da causa', 'categoria_causa'),
      campo('Ação imediata', 'acao_imediata', 36), campo('Ação corretiva', 'acao_corretiva', 50), campo('Ação preventiva', 'acao_preventiva', 36),
      campo('Responsável', 'responsavel'), campo('Setor do responsável', 'setor'),
      data('Prazo', 'prazo'), data('Novo prazo', 'prazo_reprogramado'), campo('Justificativa da reprogramação', 'justificativa_reprogramacao'),
      campo('Recursos / custo', 'recursos'), ['Situação', 14, (q) => q.s.status], campo('% de andamento', 'andamento', 10), data('Data de conclusão', 'data_conclusao'),
      campo('Medida efetivamente adotada', 'medida_adotada', 36), ['Comprovantes (fotos)', 10, (q) => (q.l.fotos_comprovante || []).length],
      campo('Como saber se funcionou', 'criterio_eficacia'), data('Data da verificação', 'data_verificacao'), campo('Quem verificou', 'verificador'),
      campo('Resultado', 'resultado'), campo('Solucionada?', 'solucionada', 12), campo('Observações', 'observacoes', 36),
    ];
  }

  const matriz = (linhas, est) => {
    const cs = colunas(est);
    return { larguras: cs.map((c) => c[1]), dados: [cs.map((c) => c[0]), ...linhas.map((q) => cs.map((c) => c[2](q)))] };
  };

  function csv(linhas, est) {
    // Texto que começa com = + - @ viraria fórmula no Excel: leva um apóstrofo na frente.
    const celula = (v) => {
      let t = String(v);
      if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
      return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    };
    return new Blob(['﻿' + matriz(linhas, est).dados.map((l) => l.map(celula).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  }

  /* ---------- .xlsx: um zip sem compressão com alguns textos XML ---------- */
  const TABELA = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = TABELA[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  function zip(arquivos) {
    const enc = new TextEncoder();
    const partes = [], central = [];
    let pos = 0;
    const bloco = (tamanho, escrever) => { const v = new DataView(new ArrayBuffer(tamanho)); escrever(v); return new Uint8Array(v.buffer); };
    for (const [nome, texto] of arquivos) {
      const n = enc.encode(nome), dados = enc.encode(texto), crc = crc32(dados);
      const comum = (v, i) => {
        v.setUint16(i, 20, true); v.setUint16(i + 2, 0x0800, true); v.setUint16(i + 4, 0, true); v.setUint32(i + 6, 0x00210000, true);
        v.setUint32(i + 10, crc, true); v.setUint32(i + 14, dados.length, true); v.setUint32(i + 18, dados.length, true); v.setUint16(i + 22, n.length, true);
      };
      const local = bloco(30, (v) => { v.setUint32(0, 0x04034b50, true); comum(v, 4); });
      const entrada = bloco(46, (v) => { v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); comum(v, 6); v.setUint32(42, pos, true); });
      partes.push(local, n, dados);
      central.push(entrada, n);
      pos += 30 + n.length + dados.length;
    }
    const tamCentral = central.reduce((a, x) => a + x.length, 0);
    const fim = bloco(22, (v) => {
      v.setUint32(0, 0x06054b50, true); v.setUint16(8, arquivos.length, true); v.setUint16(10, arquivos.length, true);
      v.setUint32(12, tamCentral, true); v.setUint32(16, pos, true);
    });
    return new Blob([...partes, ...central, fim], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }

  const xml = (t) => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const coluna = (i) => (i >= 26 ? coluna(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

  function xlsx(linhas, est) {
    const { larguras, dados } = matriz(linhas, est);
    const celula = (v, r, c) => {
      const ref = `${coluna(c)}${r + 1}`, estilo = r === 0 ? 1 : 2;
      return typeof v === 'number' ? `<c r="${ref}" s="${estilo}"><v>${v}</v></c>`
        : `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    };
    const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const planilha = `${cab}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      `<cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` +
      `<sheetData>${dados.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => celula(v, r, c)).join('')}</row>`).join('')}</sheetData>` +
      `<autoFilter ref="A1:${coluna(larguras.length - 1)}${dados.length}"/></worksheet>`;
    const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const tipo = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
    return zip([
      ['[Content_Types].xml', `${cab}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${tipo}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${tipo}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${tipo}.styles+xml"/></Types>`],
      ['_rels/.rels', `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `${cab}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets><sheet name="Plano de ação" sheetId="1" r:id="rId1"/></sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `${cab}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `${cab}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
      ['xl/worksheets/sheet1.xml', planilha],
    ]);
  }

  raiz.Planilha = { csv, xlsx };
})(this);
