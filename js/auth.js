// ──────────────────────────────────────────────────────────────────────
// AUTH
// ──────────────────────────────────────────────────────────────────────
let _criandoConta = false;
let _signupCooldownTimer = null;
const _urlRecuperacaoSenha = new URLSearchParams(location.hash.slice(1)).get('type') === 'recovery'
  || new URLSearchParams(location.search).get('type') === 'recovery';
let _recuperandoSenha = _urlRecuperacaoSenha;

function mensagemErroAuth(error, contexto = 'login') {
  const mensagem = String(error?.message || error || '');
  const status = Number(error?.status || error?.statusCode || 0);

  if (status === 429 || /rate limit|too many requests|over_email_send_rate_limit/i.test(mensagem)) {
    return 'O envio de e-mails está temporariamente indisponível por excesso de tentativas. Aguarde alguns minutos e tente novamente. Se a conta já foi criada, use “Já tenho conta”.';
  }
  if (/invalid login credentials|invalid.*credentials/i.test(mensagem)) {
    return 'E-mail ou senha incorretos.';
  }
  if (/email not confirmed/i.test(mensagem)) {
    return 'Confirme o e-mail recebido antes de entrar.';
  }
  if (contexto === 'signup' && /already|registered|exists|user/i.test(mensagem)) {
    return 'Este e-mail já está cadastrado. Use “Já tenho conta”.';
  }
  return mensagem || 'Não foi possível concluir a solicitação. Tente novamente.';
}

function iniciarCooldownCadastro(segundos = 60) {
  const btn = document.getElementById('btnCriarConta');
  if (!btn) return;

  clearInterval(_signupCooldownTimer);
  let restante = segundos;
  btn.disabled = true;
  btn.textContent = `Tente novamente em ${restante}s`;

  _signupCooldownTimer = setInterval(() => {
    restante -= 1;
    if (restante <= 0) {
      clearInterval(_signupCooldownTimer);
      _signupCooldownTimer = null;
      btn.disabled = false;
      btn.textContent = 'Criar conta';
      return;
    }
    btn.textContent = `Tente novamente em ${restante}s`;
  }, 1000);
}

let loginAgendado;
let loginEmCurso = null;

async function inicializar() {
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') {
      clearTimeout(loginAgendado);
      _recuperandoSenha = true;
      exibirRecuperacaoSenha();
      return;
    }
    if (event === 'SIGNED_IN' && session && !_criandoConta && !_recuperandoSenha) {
      // O callback da autenticação deve terminar antes da consulta ao perfil.
      clearTimeout(loginAgendado);
      loginAgendado = setTimeout(() => onLogin(session.user).catch(() => {
        toast('Não foi possível carregar o perfil. Recarregue a página.', 'error');
      }), 0);
    }
    if (event === 'SIGNED_OUT') {
      clearTimeout(loginAgendado);
      const haviaSessao = !!state.user;
      mostrarLogin();
      if (haviaSessao) location.reload();
    }
  });

  const { data: { session } } = await db.auth.getSession();
  if (session?.user) {
    if (_recuperandoSenha) exibirRecuperacaoSenha();
    else await onLogin(session.user);
  } else {
    mostrarLogin();
  }
}

function exibirRecuperacaoSenha() {
  document.getElementById('loginOverlay')?.classList.remove('hidden');
  document.getElementById('loginForm')?.classList.add('hidden');
  document.getElementById('signupForm')?.classList.add('hidden');
  document.getElementById('recoveryForm')?.classList.remove('hidden');
  document.getElementById('btnAuthToggle')?.classList.add('hidden');
  document.getElementById('loginError')?.classList.add('hidden');
  setTimeout(() => document.getElementById('recoverySenha')?.focus(), 0);
}

// ──────────────────────────────────────────────────────────────────────
// PERFIS E PERMISSÕES
// ──────────────────────────────────────────────────────────────────────
const PERFIS_LABEL = {
  estagiario:     'Estagiário',
  advogado:       'Advogado',
  coordenador:    'Coordenador',
  socio:          'Sócio',
  socio_fundador: 'Sócio Fundador',
  financeiro:     'Financeiro',
  controller:     'Controller',
  admin:          'Admin',
  adm:            'Admin',
};

const PERMISSOES = {
  admin:          { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:1, financeiro:1, configuracoes:1 },
  adm:            { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:1, financeiro:1, configuracoes:1 },
  socio_fundador: { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:1, financeiro:1, configuracoes:1 },
  socio:          { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:1, financeiro:1, configuracoes:0 },
  coordenador:    { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:1, financeiro:0, configuracoes:0 },
  advogado:       { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:1, financeiro:0, configuracoes:0 },
  estagiario:     { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:0, financeiro:0, configuracoes:0 },
  financeiro:     { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:1, financeiro:1, configuracoes:0 },
  controller:     { painel:1, agenda:1, atividades:1, pastas:1, relatorios:1, pipeline:0, financeiro:0, configuracoes:0 },
};

// Perfis com visibilidade de dados gerenciais (produtividade, auditoria)
const PERFIS_GESTAO = ['socio', 'socio_fundador', 'controller', 'coordenador'];

function podeAcessar(view) {
  const p = state.meuPerfil?.perfil || 'estagiario';
  if (view==='configuracoes' && p==='advogado' && state.meuPerfil?.acesso_cadastros) return true;
  return !!(PERMISSOES[p] || PERMISSOES.estagiario)[view];
}

// ── Permissões de CRUD ─────────────────────────────────────────────────
function podeAlterarDataPrazo() {
  return ['socio','socio_fundador','controller','coordenador'].includes(state.meuPerfil?.perfil || '');
}
function podeEditarDatasDoPrazo(prazo) {
  if (podeAlterarDataPrazo()) return true;
  if (state.meuPerfil?.perfil !== 'advogado' || state.user?.email?.toLowerCase() !== 'lucca@ngadvogados.com.br'
    || state.empresaId !== '12311f74-21af-4a72-9b60-6a06399e7f87') return false;
  const nomes = [state.meuPerfil.nome, 'Lucca Blois', 'Lucca Blois Rodrigues Ventura']
    .filter(Boolean).map(nome => nome.trim().toLowerCase());
  return String(prazo?.responsavel || '').split(/[;,]/).some(nome => nomes.includes(nome.trim().toLowerCase()));
}
function podeEditarRegistro() {
  return ['socio','socio_fundador','admin','adm','controller','coordenador','advogado'].includes(state.meuPerfil?.perfil || '');
}
function podeExcluirRegistro() {
  return ['socio','socio_fundador','admin','adm'].includes(state.meuPerfil?.perfil || '');
}

function aplicarPermissoes() {
  const p = state.meuPerfil?.perfil || 'estagiario';
  const mapa = PERMISSOES[p] || PERMISSOES.estagiario;

  document.querySelectorAll('.nav-tab[data-view]').forEach(btn => {
    btn.style.display = podeAcessar(btn.dataset.view) ? '' : 'none';
  });

  const riscoFinanceiro=document.getElementById('riskFinanceiroVencido')?.closest('button');
  if (riscoFinanceiro) riscoFinanceiro.style.display=podeAcessar('financeiro')?'':'none';
  const btnCfg = document.querySelector('.hdr-btn[title="Configurações"]');
  if (btnCfg) btnCfg.style.display = podeAcessar('configuracoes') ? '' : 'none';

  const viewAtiva = document.querySelector('.view.is-active')?.id?.replace('view-', '');
  if (viewAtiva && !podeAcessar(viewAtiva)) {
    const primeira = Object.keys(mapa).find(v => mapa[v]);
    if (primeira) navegarPara(primeira);
  }
}

async function onLogin(user) {
  if (state.user && state.user.id !== user.id) {
    mostrarLogin();
    location.reload();
    return;
  }
  if (loginEmCurso) return loginEmCurso;
  if (state.user?.id === user.id && state.meuPerfil) return;
  loginEmCurso = abrirSessaoDoUsuario(user);
  try { await loginEmCurso; } finally { loginEmCurso = null; }
}

async function abrirSessaoDoUsuario(user) {
  state.user = user;
  let { data, error } = await db
    .from('usuarios_empresa')
    .select('empresa_id, nome, perfil, area_id, acesso_cadastros')
    .eq('user_id', user.id)
    .maybeSingle(); // .single() retornava 406 quando 0 linhas (PGRST116)

  if (state.user?.id !== user.id) return;
  if (error) {
    toast('Erro ao carregar perfil: ' + error.message, 'error');
    await db.auth.signOut({ scope: 'local' });
    mostrarLogin();
    return;
  }

  // Recupera cadastros que criaram o usuário no Auth, mas foram interrompidos
  // antes de criar empresa/vínculo (por exemplo, por limite de e-mail).
  const cadastro = user.user_metadata || {};
  if (!data && cadastro.empresa) {
    const { error: rpcError } = await db.rpc('criar_empresa_e_usuario', {
      p_nome_usuario: cadastro.nome || user.email,
      p_nome_empresa: cadastro.empresa,
    });

    if (!rpcError) {
      const perfilCriado = await db
        .from('usuarios_empresa')
        .select('empresa_id, nome, perfil, area_id, acesso_cadastros')
        .eq('user_id', user.id)
        .maybeSingle();
      data = perfilCriado.data;
      error = perfilCriado.error;
    } else {
      error = rpcError;
    }
  }

  if (state.user?.id !== user.id) return;
  if (error) {
    toast('Erro ao concluir cadastro: ' + error.message, 'error');
    await db.auth.signOut({ scope: 'local' });
    mostrarLogin();
    return;
  }

  if (!data) {
    toast('Usuário sem empresa vinculada. Contate o administrador.', 'error');
    await db.auth.signOut();
    return;
  }
  state.empresaId = data.empresa_id;
  state.meuPerfil = data;
  if (typeof aplicarTemaSalvo === 'function') aplicarTemaSalvo();

  const nome = (data.nome || user.email || 'Usuário').toUpperCase();
  const perfilLabel = (PERFIS_LABEL[data.perfil] || data.perfil || '').toUpperCase();
  document.querySelector('.user-info strong').textContent = nome;
  document.querySelector('.user-info span').textContent   = perfilLabel;
  const sysTag = document.querySelector('.sys-tag');
  if (sysTag) sysTag.textContent = `Login: ${nome}  |  Perfil: ${perfilLabel}`;

  // Avatar com iniciais do usuário no header
  const partes = nome.trim().split(/\s+/);
  const iniciais = partes.length >= 2
    ? partes[0][0] + partes[partes.length - 1][0]
    : partes[0].slice(0, 2);
  const avatarEl = document.getElementById('hdrUserAvatar');
  if (avatarEl) { avatarEl.textContent = iniciais; avatarEl.title = nome; }

  aplicarPermissoes();
  esconderLogin();
  // A consulta da VPS não depende dos cadastros. A exibição combinada aguarda ambos.
  const base = carregarDados();
  const integrado = window.NGPrazos?.integra?.(state.empresaId);
  if (integrado) window.NGPrazos.mount(state.empresaId, base);
  await base;
  if (state.user?.id !== user.id || state.empresaId !== data.empresa_id) return;
  if (!integrado) window.NGPrazos?.mount(state.empresaId);
  aplicarPermissoes();
  _iniciarRealtime();
  _iniciarIdleTimer();
}

function mostrarLogin() {
  window.historicoHub?.limpar();
  state.user = null;
  state.meuPerfil = null;
  state.empresaId = null;
  _pararRealtime();
  _pararIdleTimer();
  _pararAuthActivityListeners();
  window.NGPrazos?.unmount();
  document.getElementById('loginOverlay').classList.remove('hidden');
  document.getElementById('btnEntrar').disabled = false;
  document.getElementById('btnEntrar').textContent = 'Entrar';
  if (typeof setAuthMode === 'function') setAuthMode('login');
}

async function fazerLogout() {
  _pararRealtime();
  _pararIdleTimer();
  _pararAuthActivityListeners();
  try {
    await db.auth.signOut({ scope: 'local' });
  } catch (err) {
    console.warn('[auth] falha ao encerrar sessão remota:', err.message);
  }
  try {
    Object.keys(localStorage)
      .filter(k => k.startsWith('sb-') || k.includes('supabase.auth'))
      .forEach(k => localStorage.removeItem(k));
  } catch { /* ignora limpeza local indisponível */ }
  state.user = null;
  state.meuPerfil = null;
  state.empresaId = null;
  state.pastas = [];
  state.prazos = [];
  state.tarefas = [];
  state.clientes = [];
  state.intimacoes = [];
  state.erroCaixaNativa = false;
  agendaEventos.length = 0;
  mostrarLogin();
  toast('Sessão encerrada.');
}

// ── IDLE TIMEOUT ────────────────────────────────────────────────────────
// Encerra sessão após 4h de inatividade; avisa com toast nos últimos 5min.
const IDLE_TIMEOUT_MS  = 4 * 60 * 60 * 1000;   // 4 horas
const IDLE_WARN_MS     = IDLE_TIMEOUT_MS - 5 * 60 * 1000; // aviso 5min antes

let _idleTimer      = null;
let _idleWarnTimer  = null;
let _idleWarnShown  = false;
let _authActivityBound = false;
const _authActivityEvents = ['mousemove', 'keydown', 'touchstart', 'click'];

let _idleThrottle = null;
function _resetIdleTimer() {
  if (_idleThrottle) return;
  _idleThrottle = setTimeout(() => { _idleThrottle = null; }, 2000);

  clearTimeout(_idleTimer);
  clearTimeout(_idleWarnTimer);
  _idleWarnShown = false;

  _idleWarnTimer = setTimeout(() => {
    if (!state.user) return;
    _idleWarnShown = true;
    toast('Sua sessão encerrará em 5 minutos por inatividade.', 'error');
  }, IDLE_WARN_MS);

  _idleTimer = setTimeout(async () => {
    if (!state.user) return;
    toast('Sessão encerrada por inatividade.', 'error');
    await fazerLogout();
  }, IDLE_TIMEOUT_MS);
}

function _pararIdleTimer() {
  clearTimeout(_idleTimer);
  clearTimeout(_idleWarnTimer);
}

function _pararAuthActivityListeners() {
  if (!_authActivityBound) return;
  _authActivityEvents.forEach(ev => {
    document.removeEventListener(ev, _resetIdleTimer);
  });
  _authActivityBound = false;
}

function _iniciarIdleTimer() {
  _resetIdleTimer();
  if (_authActivityBound) return;
  _authActivityEvents.forEach(ev => {
    document.addEventListener(ev, _resetIdleTimer, { passive: true });
  });
  _authActivityBound = true;
}

function esconderLogin() {
  document.getElementById('loginOverlay').classList.add('hidden');
}

document.getElementById('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnEntrar');
  const err = document.getElementById('loginError');
  btn.disabled = true;
  btn.textContent = 'Entrando…';
  err.classList.add('hidden');
  try {
    const { error } = await db.auth.signInWithPassword({
      email:    document.getElementById('loginEmail').value.trim(),
      password: document.getElementById('loginSenha').value,
    });
    if (error) throw error;
  } catch (er) {
    err.textContent = mensagemErroAuth(er, 'login');
    err.classList.remove('hidden');
    btn.disabled = false;
    btn.textContent = 'Entrar';
  }
});

function setAuthMode(modo) {
  const isSignup = modo === 'signup';
  document.getElementById('recoveryForm')?.classList.add('hidden');
  document.getElementById('loginForm')?.classList.toggle('hidden', isSignup);
  document.getElementById('signupForm')?.classList.toggle('hidden', !isSignup);
  const btn = document.getElementById('btnAuthToggle');
  if (btn) {
    btn.classList.remove('hidden');
    btn.textContent = isSignup ? 'Já tenho conta' : 'Criar nova conta';
  }
  const err = document.getElementById('loginError');
  if (err) err.classList.add('hidden');
}

document.getElementById('btnAuthToggle')?.addEventListener('click', () => {
  const signupAberto = !document.getElementById('signupForm')?.classList.contains('hidden');
  setAuthMode(signupAberto ? 'login' : 'signup');
});

document.getElementById('recoveryForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const senha = document.getElementById('recoverySenha').value;
  const confirmar = document.getElementById('recoverySenhaConfirmar').value;
  const btn = document.getElementById('btnSalvarNovaSenha');
  const erro = document.getElementById('loginError');
  erro.classList.add('hidden');

  if (senha.length < 8) {
    erro.textContent = 'A nova senha deve ter ao menos 8 caracteres.';
    erro.classList.remove('hidden');
    return;
  }
  if (senha !== confirmar) {
    erro.textContent = 'As senhas informadas não coincidem.';
    erro.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Salvando…';
  const email = (await db.auth.getUser()).data.user?.email || '';
  const { error } = await db.auth.updateUser({ password: senha });
  if (error) {
    erro.textContent = 'Não foi possível definir a senha: ' + mensagemErroAuth(error);
    erro.classList.remove('hidden');
    btn.disabled = false;
    btn.textContent = 'Definir nova senha';
    return;
  }

  _recuperandoSenha = false;
  history.replaceState(null, '', location.pathname);
  await db.auth.signOut({ scope: 'local' });
  document.getElementById('recoveryForm').reset();
  setAuthMode('login');
  document.getElementById('loginEmail').value = email;
  toast('Senha definida com sucesso. Entre novamente com a nova senha.');
});

document.getElementById('signupForm')?.addEventListener('submit', async e => {
  e.preventDefault();
  const btn = document.getElementById('btnCriarConta');
  const err = document.getElementById('loginError');
  btn.disabled = true;
  btn.textContent = 'Criando…';
  err.classList.add('hidden');
  try {
    const nome = document.getElementById('signupNome').value.trim();
    const empresa = document.getElementById('signupEmpresa').value.trim();
    const email = document.getElementById('signupEmail').value.trim();
    const senha = document.getElementById('signupSenha').value;
    if (!nome || !empresa || !email || !senha) throw new Error('Preencha todos os campos.');

    _criandoConta = true;
    let { data: signUpData, error: signUpError } = await db.auth.signUp({
      email,
      password: senha,
      options: { data: { nome, empresa } },
    });
    if (signUpError) {
      const jaExiste = /already|registered|exists|user/i.test(signUpError.message || '');
      if (!jaExiste) throw signUpError;
      const loginExistente = await db.auth.signInWithPassword({ email, password: senha });
      if (loginExistente.error) {
        throw new Error('Este e-mail já existe. Use "Já tenho conta" ou informe a senha correta para concluir o vínculo da empresa.');
      }
      signUpData = loginExistente.data;
    }

    const userId = signUpData?.user?.id;
    if (!userId) throw new Error('Conta criada. Confirme o e-mail e faça login.');

    if (!signUpData.session) {
      const loginNovo = await db.auth.signInWithPassword({ email, password: senha });
      if (loginNovo.error) {
        throw new Error('Conta criada. Confirme o e-mail e depois entre com sua senha para concluir o cadastro da empresa.');
      }
      signUpData = loginNovo.data;
    }

    const { error: rpcError } = await db.rpc('criar_empresa_e_usuario', {
      p_nome_usuario: nome,
      p_nome_empresa: empresa,
    });
    if (rpcError) {
      throw new Error('Conta autenticada, mas não foi possível cadastrar a empresa: ' + rpcError.message);
    }

    toast('Conta e empresa cadastradas. Você já pode usar o sistema.');
    if (signUpData.session?.user) await onLogin(signUpData.session.user);
    else await db.auth.signOut({ scope: 'local' });
    setAuthMode('login');
    document.getElementById('loginEmail').value = email;
  } catch (er) {
    const limiteAtingido = Number(er?.status || er?.statusCode || 0) === 429
      || /rate limit|too many requests|over_email_send_rate_limit/i.test(String(er?.message || ''));
    err.textContent = mensagemErroAuth(er, 'signup');
    err.classList.remove('hidden');
    if (limiteAtingido) iniciarCooldownCadastro();
  } finally {
    _criandoConta = false;
    if (!_signupCooldownTimer) {
      btn.disabled = false;
      btn.textContent = 'Criar conta';
    }
  }
});

document.getElementById('btnLogout')?.addEventListener('click', fazerLogout);
