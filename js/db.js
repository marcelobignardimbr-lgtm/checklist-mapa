/* Banco do aparelho (IndexedDB). Nome próprio, para não misturar com outros apps.
 *
 * Com servidor, cada gravação ou exclusão nas tabelas sincronizadas entra numa fila (uma entrada por
 * registro). A entrada guarda a "base": como o registro estava quando o servidor o conhecia, para
 * juntar as mudanças se outro aparelho também mexeu nele. */
(function (raiz) {
  'use strict';

  const NOME = 'checklist-mapa';
  const VERSAO = 3; // 2: tabela 'planos'; 3: usuários, fila de envio, versões e configuração
  const TABELAS = ['estabelecimentos', 'avaliacoes', 'fotos', 'planos', 'usuarios', 'fila', 'versoes', 'config'];
  const SINCRONIZADAS = ['estabelecimentos', 'avaliacoes', 'planos'];
  let conexao;
  let ultimaEscrita = 0;

  function abrir() {
    if (conexao) return conexao;
    conexao = new Promise((ok, erro) => {
      const req = indexedDB.open(NOME, VERSAO);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const t of TABELAS) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' });
      };
      req.onsuccess = () => {
        req.result.onversionchange = () => { req.result.close(); location.reload(); };
        ok(req.result);
      };
      req.onerror = () => erro(req.error);
    });
    return conexao;
  }

  async function operar(tabela, modo, fn) {
    const db = await abrir();
    return new Promise((ok, erro) => {
      const tx = db.transaction(tabela, modo);
      const req = fn(tx.objectStore(tabela));
      tx.oncomplete = () => ok(req && req.result);
      tx.onerror = () => erro(tx.error);
      tx.onabort = () => erro(tx.error);
    });
  }

  const listar = (t) => operar(t, 'readonly', (s) => s.getAll());
  const obter = (t, id) => operar(t, 'readonly', (s) => s.get(id));
  const gravarLocal = (t, reg) => operar(t, 'readwrite', (s) => s.put(reg));
  const apagarLocal = (t, id) => operar(t, 'readwrite', (s) => s.delete(id));

  /* Compara sem depender da ordem dos campos. */
  function texto(v) {
    if (Array.isArray(v)) return '[' + v.map((x) => texto(x === undefined ? null : x)).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + texto(v[k])).join(',') + '}';
    return JSON.stringify(v === undefined ? null : v);
  }
  const igual = (a, b) => texto(a) === texto(b);

  // Uma operação por vez: gravação da tela e chegada de dados do servidor não se atropelam.
  let vez = Promise.resolve();
  function travar(fn) {
    const r = vez.then(fn);
    vez = r.catch(() => {});
    return r;
  }

  const sincroniza = (t) => SINCRONIZADAS.includes(t) && raiz.Servidor && raiz.Servidor.ativo();
  const novoEnvio = () => U.uuid();

  async function enfileirar(tabela, id, base, excluido) {
    const chave = `${tabela}:${id}`;
    const item = await obter('fila', chave);
    const versao = (await obter('versoes', chave)) || {};
    await gravarLocal('fila', {
      id: chave, tabela, reg_id: id, fila_id: novoEnvio(), excluido: !!excluido, erro: null,
      base: item ? item.base : base || null,
      base_versao: item ? item.base_versao : versao.versao || 0,
    });
    raiz.Sinc.agendar();
  }

  const gravar = (t, reg) => travar(async () => {
    if (!sincroniza(t)) { await gravarLocal(t, reg); return; }
    const antes = await obter(t, reg.id);
    if (antes && igual(antes, reg)) return; // nada mudou: não envia de novo
    ultimaEscrita = Date.now();
    await gravarLocal(t, reg);
    await enfileirar(t, reg.id, antes, false);
  });

  const apagar = (t, id) => travar(async () => {
    if (!sincroniza(t)) { await apagarLocal(t, id); return; }
    const antes = await obter(t, id);
    await apagarLocal(t, id);
    if (antes) await enfileirar(t, id, antes, true);
  });

  /* No primeiro acesso de um aparelho: o que já existia nele sobe para o servidor. */
  const enviarTudo = () => travar(async () => {
    for (const t of SINCRONIZADAS) {
      for (const reg of await listar(t)) {
        const chave = `${t}:${reg.id}`;
        if (!(await obter('versoes', chave)) && !(await obter('fila', chave))) await enfileirar(t, reg.id, null, false);
      }
    }
  });

  raiz.DB = {
    SINCRONIZADAS, listar, obter, gravar, apagar, gravarLocal, apagarLocal, travar, igual, enviarTudo,
    ultimaEscrita: () => ultimaEscrita,
  };
})(this);
