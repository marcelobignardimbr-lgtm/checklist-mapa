/* Telas de acesso: entrar, primeiro acesso, minha conta e usuários. Só valem com servidor. */
(function () {
  'use strict';
  const { h } = U;

  const campo = (rotulo, el, dica) => h('label', { class: 'campo' }, h('span', null, rotulo), el, dica ? h('small', null, dica) : null);
  const senhaNova = () => h('input', { type: 'password', autocomplete: 'new-password' });
  const texto = (extra) => h('input', { type: 'text', autocapitalize: 'none', autocomplete: 'off', ...extra });

  /* Formulário com mensagem de erro e botão travado enquanto trabalha. */
  function formulario(titulo, dica, campos, botaoTexto, enviar) {
    const erro = h('p', { class: 'msg-erro', role: 'alert' });
    const botao = h('button', { class: 'btn primario grande', type: 'submit' }, botaoTexto);
    return h('form', { class: 'cartao', onsubmit: async (e) => {
      e.preventDefault();
      botao.disabled = true;
      erro.textContent = '';
      botao.textContent = 'Aguarde…';
      try { await enviar(); }
      catch (ex) { erro.textContent = ex.message || String(ex); }
      botao.disabled = false;
      botao.textContent = botaoTexto;
    } }, h('h2', null, titulo), dica ? h('p', { class: 'dica' }, dica) : null, ...campos, erro, botao);
  }

  async function login() {
    let primeiro = false;
    if (navigator.onLine) {
      try { primeiro = !(await Servidor.chamar('estado')).instalado; }
      catch (e) {
        if (!e.rede) throw e;
      }
    }
    const codigo = texto({ autocapitalize: 'characters' });
    const nome = h('input', { type: 'text', autocomplete: 'name' });
    const usuario = texto({ autocomplete: 'username' });
    const senha = h('input', { type: 'password', autocomplete: primeiro ? 'new-password' : 'current-password' });
    const senha2 = senhaNova();
    return h('div', { class: 'pagina estreita' }, formulario(primeiro ? 'Primeiro acesso' : 'Entrar',
      primeiro ? 'Crie o usuário administrador.' : null,
      [primeiro ? campo('Código de instalação', codigo, 'Aparece na planilha do Google, no menu Checklist MAPA.') : null,
        primeiro ? campo('Seu nome', nome) : null,
        campo('Usuário', usuario),
        campo('Senha', senha, primeiro ? `Mínimo de ${Dados.SENHA_MIN} caracteres.` : null),
        primeiro ? campo('Repita a senha', senha2) : null],
      primeiro ? 'Criar administrador' : 'Entrar',
      async () => {
        if (primeiro) {
          if (senha.value !== senha2.value) throw new Error('As duas senhas não são iguais.');
          await Telas.empresa(); // garante os dados deste aparelho antes de enviar tudo
          await Dados.primeiroAdmin({ nome: nome.value, login: usuario.value, senha: senha.value }, codigo.value);
        } else await Dados.entrar(usuario.value, senha.value);
        // Baixa o que está no servidor antes de mostrar o início.
        await Promise.race([Sinc.agora(), new Promise((ok) => setTimeout(ok, 15000))]);
        App.ir('#/inicio');
      }));
  }

  async function conta() {
    const s = Dados.sessao();
    if (!s) return h('div', { class: 'pagina estreita' }, h('p', null, 'Este app está funcionando sem acesso com senha.'));
    const atual = h('input', { type: 'password', autocomplete: 'current-password' });
    const nova = senhaNova();
    const nova2 = senhaNova();
    const pagina = h('div', { class: 'pagina estreita' },
      h('h1', null, 'Minha conta'),
      h('div', { class: 'cartao' }, h('p', null, `${s.nome} (${s.login}) · ${s.perfil === 'ADMIN' ? 'administrador' : 'avaliador'}`),
        h('button', { class: 'btn secundario', onclick: async () => {
          if (!(await U.confirmar('Sair do app?', 'Os dados continuam guardados neste aparelho. O que ainda não foi enviado sobe quando você entrar de novo com internet.', 'Sair'))) return;
          Dados.sair();
          App.ir('#/login');
        } }, 'Sair')),
      formulario('Trocar minha senha', null,
        [campo('Senha atual', atual), campo('Senha nova', nova, `Mínimo de ${Dados.SENHA_MIN} caracteres.`), campo('Repita a senha nova', nova2)],
        'Trocar senha', async () => {
          if (nova.value !== nova2.value) throw new Error('As duas senhas novas não são iguais.');
          await Dados.trocarSenha(s, nova.value, atual.value);
          atual.value = nova.value = nova2.value = '';
          U.aviso('Senha trocada.');
        }));
    if (Dados.ehAdmin()) pagina.append(usuarios(s));
    return pagina;
  }

  function usuarios(s) {
    const lista = h('div', { class: 'lista' }, h('p', { class: 'dica' }, 'Carregando…'));
    async function carregar() {
      try {
        const todos = await Dados.listarUsuarios();
        lista.replaceChildren(...todos.map((u) => {
          const novaSenha = senhaNova();
          const acao = async (fn, ok) => {
            try { await fn(); U.aviso(ok); carregar(); }
            catch (e) { U.aviso(e.message, 'erro'); }
          };
          return h('div', { class: 'cartao' + (u.ativo ? '' : ' inativo') },
            h('p', null, h('strong', null, u.nome), ` (${u.login}) · ${u.perfil === 'ADMIN' ? 'administrador' : 'avaliador'}${u.ativo ? '' : ' · desativado'}`),
            u.id === s.id ? null : [
              campo('Senha nova para este usuário', novaSenha),
              h('div', { class: 'botoes' },
                h('button', { class: 'btn secundario pequeno', onclick: () => acao(() => Dados.trocarSenha(u, novaSenha.value), 'Senha trocada.') }, 'Trocar a senha'),
                h('button', { class: 'btn secundario pequeno', onclick: () => acao(() => Dados.alterarUsuario({ id: u.id, ativo: !u.ativo }), u.ativo ? 'Usuário desativado.' : 'Usuário reativado.') }, u.ativo ? 'Desativar' : 'Reativar'))]);
        }));
      } catch (e) { lista.replaceChildren(h('p', { class: 'dica' }, e.rede ? 'Precisa de internet para ver os usuários.' : e.message)); }
    }
    const nome = h('input', { type: 'text' });
    const login = texto();
    const senha = senhaNova();
    const perfil = h('select', null, h('option', { value: 'AVALIADOR' }, 'Avaliador'), h('option', { value: 'ADMIN' }, 'Administrador'));
    carregar();
    return h('div', null, h('h2', null, 'Usuários'), lista,
      formulario('Incluir usuário', 'Todos veem e preenchem as mesmas avaliações. Só o administrador cadastra usuários.',
        [campo('Nome', nome), campo('Usuário', login), campo('Senha', senha, `Mínimo de ${Dados.SENHA_MIN} caracteres.`), campo('Perfil', perfil)],
        'Incluir', async () => {
          await Dados.criarUsuario({ nome: nome.value, login: login.value, senha: senha.value, perfil: perfil.value });
          nome.value = login.value = senha.value = '';
          U.aviso('Usuário incluído.');
          carregar();
        }));
  }

  App.registrar('login', login);
  App.registrar('conta', conta);
})();
