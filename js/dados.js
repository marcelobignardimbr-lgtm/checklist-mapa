/* Login, sessão e usuários. Baseado no app do O Pão.
 *
 * A senha nunca é guardada nem enviada: o aparelho calcula uma chave PBKDF2-SHA256 (com sal) e o
 * servidor guarda só o "verificador" (SHA-256 da chave). Sem internet, entra quem já entrou antes
 * neste aparelho. Cadastro de usuários precisa de internet. */
(function (raiz) {
  'use strict';

  const ITERACOES = 150000;
  const SENHA_MIN = 8;
  const FRACAS = ['12345678', '123456789', 'senha123', 'password', 'qwerty123', '11111111', 'abcdefgh'];
  const CHAVE_SESSAO = 'checklist-mapa.sessao';

  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const deHex = (s) => new Uint8Array(s.match(/../g).map((x) => parseInt(x, 16)));

  /* Devolve { sal, hash }. "hash" é a chave PBKDF2: só existe na memória. */
  async function hashSenha(senha, salHex) {
    if (!crypto.subtle) throw new Error('Este endereço não permite login seguro. Abra o app pelo endereço https.');
    const sal = salHex ? deHex(salHex) : crypto.getRandomValues(new Uint8Array(16));
    const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: ITERACOES }, chave, 256);
    return { sal: hex(sal), hash: hex(bits) };
  }

  const sha256 = async (texto) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)));

  async function credencial(senha) {
    const { sal, hash } = await hashSenha(senha);
    return { sal, verificador: await sha256(hash) };
  }

  function erroSenha(senha, login) {
    if (!senha || senha.length < SENHA_MIN) return `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`;
    if (FRACAS.includes(senha.toLowerCase())) return 'Senha muito fácil. Escolha outra.';
    if (new Set(senha).size < 3) return 'Senha muito repetitiva. Escolha outra.';
    if (login && senha.toLowerCase() === String(login).toLowerCase()) return 'A senha não pode ser igual ao usuário.';
    return null;
  }

  const normalizarLogin = (l) => String(l || '').trim().toLowerCase();

  function conferirDados(nome, login) {
    if (!String(nome || '').trim()) throw new Error('Informe o nome.');
    if (!/^[a-z0-9._@-]{3,40}$/.test(login)) throw new Error('Usuário: 3 a 40 letras, números, ponto, hífen ou @, sem espaço.');
  }

  /* ---------- sessão ---------- */
  function sessao() {
    try { return JSON.parse(localStorage.getItem(CHAVE_SESSAO)); } catch (e) { return null; }
  }
  const gravarSessao = (s) => { localStorage.setItem(CHAVE_SESSAO, JSON.stringify(s)); return s; };
  function sair() {
    const s = sessao();
    localStorage.removeItem(CHAVE_SESSAO);
    if (s && s.token && Servidor.ativo()) Servidor.chamar('sair', { token: s.token }).catch(() => {});
  }
  const ehAdmin = () => { const s = sessao(); return !!(s && s.perfil === 'ADMIN'); };
  const semToken = () => { const s = sessao(); return !!(s && Servidor.ativo() && !s.token); };

  const daSessao = (u, token) => ({ id: u.id, login: u.login, nome: u.nome, perfil: u.perfil, token });

  async function aposEntrar(r) {
    await DB.gravarLocal('usuarios', r.usuario);
    gravarSessao(daSessao(r.usuario, r.token));
    await DB.enviarTudo();
  }

  /* ---------- primeiro acesso e login ---------- */
  async function primeiroAdmin({ nome, login, senha }, codigo) {
    login = normalizarLogin(login);
    conferirDados(nome, login);
    const e = erroSenha(senha, login);
    if (e) throw new Error(e);
    const usuario = { id: U.uuid(), nome: String(nome).trim(), login, ...(await credencial(senha)) };
    await aposEntrar(await Servidor.chamar('instalar', { codigo, usuario }));
  }

  async function entrar(login, senha) {
    login = normalizarLogin(login);
    const errado = 'Usuário ou senha incorretos.';
    if (navigator.onLine) {
      try {
        const { sal } = await Servidor.chamar('sal', { login });
        const { hash } = await hashSenha(senha || '', sal);
        await aposEntrar(await Servidor.chamar('entrar', { login, chave: hash }));
        return;
      } catch (e) {
        if (!e.rede) throw e; // senha errada, bloqueio etc.: não tenta no aparelho
      }
    }
    const u = (await DB.listar('usuarios')).find((x) => x.login === login);
    const { hash } = await hashSenha(senha || 'x', u && u.sal);
    if (!u || !u.verificador || (await sha256(hash)) !== u.verificador) {
      throw new Error(errado + ' Sem internet, só entra quem já entrou antes neste aparelho.');
    }
    gravarSessao(daSessao(u));
  }

  /* ---------- usuários (com internet) ---------- */
  const token = () => {
    const s = sessao();
    if (!s || !s.token) throw new Error('Saia e entre de novo, com internet, para mexer em usuários.');
    return s.token;
  };

  const listarUsuarios = async () => (await Servidor.chamar('usuarios', { token: token() })).usuarios;

  async function criarUsuario({ nome, login, senha, perfil }) {
    login = normalizarLogin(login);
    conferirDados(nome, login);
    const e = erroSenha(senha, login);
    if (e) throw new Error(e);
    await Servidor.chamar('salvarUsuario', { token: token(), usuario: { id: U.uuid(), nome: nome.trim(), login, perfil, ativo: true, ...(await credencial(senha)) } });
  }

  const alterarUsuario = (usuario) => Servidor.chamar('salvarUsuario', { token: token(), usuario });

  /* senhaAtual só é exigida para trocar a própria senha. */
  async function trocarSenha(u, novaSenha, senhaAtual) {
    const e = erroSenha(novaSenha, u.login);
    if (e) throw new Error(e);
    const s = sessao();
    const dados = { token: token(), usuario: { id: u.id, ...(await credencial(novaSenha)) } };
    if (u.id === s.id) {
      const eu = await DB.obter('usuarios', s.id);
      dados.chave_atual = (await hashSenha(senhaAtual || '', eu && eu.sal)).hash;
    }
    const r = await Servidor.chamar('salvarUsuario', dados);
    if (u.id === s.id) await DB.gravarLocal('usuarios', r.usuario);
  }

  raiz.Dados = { SENHA_MIN, erroSenha, sessao, gravarSessao, sair, ehAdmin, semToken, primeiroAdmin, entrar, listarUsuarios, criarUsuario, alterarUsuario, trocarSenha };
})(this);
