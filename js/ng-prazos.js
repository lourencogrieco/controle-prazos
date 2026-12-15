(() => {
  // O backend sincroniza os prazos de Lourenço com seu Claudinho pessoal.
  // Lucca e Jerônimo controlam seus prazos e dão baixa pelo Legal Hub.
  const OFFICE = '12311f74-21af-4a72-9b60-6a06399e7f87';
  let cleanup = null,
    dashboardData = null,
    dashboardError = '',
    dashboardUpdatedAt = '',
    abrirNovoPrazo = null,
    openTask = null,
    showPeriod = null,
    refreshNative = null,
    atualizarDistribuicoes = null, posicao = null, restaurarPosicao = null;
  let fonteIntimacoes = null, abrirPublicacao = null, erroIntimacoes = '';
  const root = document.getElementById('ng-prazos-preview');
  window.NGPrazos = {
    active: false,
    posicao() { return posicao?.(); },
    restaurarPosicao(p) { restaurarPosicao?.(p); },
    fonteIntimacoes() { return fonteIntimacoes; },
    avisoIntimacoes() { return this.active ? erroIntimacoes || (fonteIntimacoes ? '' : 'Carregando publicações da VPS…') : ''; },
    abrirPublicacao(id) { return abrirPublicacao?.(id); },
    getDashboard() {
      return {
        loaded: !!dashboardData,
        error: dashboardError,
        updatedAt: dashboardUpdatedAt,
        user: dashboardData?.user,
        tasks: dashboardData ? consultaTasks(dashboardData) : [],
        lawyers: dashboardData?.lawyers || {},
      };
    },
    novoPrazo(pasta = null) {
      if (abrirNovoPrazo) abrirNovoPrazo(pasta);
      else toast('Aguarde o carregamento do controle de prazos.', 'error');
    },
    open(id) {
      if (!dashboardData || !consultaTasks(dashboardData, true).some(t => t.id === id)) return false;
      root.hidden = false;
      openTask?.(id);
      return true;
    },
    showToday(todos = false) {
      return this.showPeriod('hoje', todos);
    },
    showPeriod(period, todos = false) {
      if (!showPeriod) return false;
      root.hidden = false;
      showPeriod(period, todos);
      return true;
    },
    distribuicaoDoProcesso(cnj) {
      if (!this.active || !cnj) return null;
      const numero = cnj.replace(/[.-]/g, '');
      return dashboardData?.distributions?.find(r => r.cnj.replace(/[.-]/g, '') === numero) || null;
    },
    atualizarDistribuicoes() { return atualizarDistribuicoes?.(); },
    refreshNative() { refreshNative?.(); },
    integra(office) { return office === OFFICE; },
    mount(office, base) {
      this.unmount();
      if (!office) return;
      this.active = this.integra(office);

      root.hidden = false;
      root.innerHTML = templatePrazosEscritorio();
      cleanup = initialize(root, this.active, base);
    },
    unmount() {
      if (cleanup) cleanup();
      cleanup = null;
      this.active = false;
      dashboardData = null;
      dashboardError = '';
      dashboardUpdatedAt = '';
      openTask = null;
      abrirNovoPrazo = null;
      showPeriod = null;
      refreshNative = null;
      atualizarDistribuicoes = posicao = restaurarPosicao = null;
      root.hidden = true;
      root.replaceChildren();
      fonteIntimacoes = null;
      abrirPublicacao = null;
      erroIntimacoes = '';
    },
  };
  function consultaTasks(data, incluirCancelados = false) {
    const native = typeof state !== 'undefined' ? prazosNativosParaConsulta(state.prazos, state.usuarios, data.tasks, incluirCancelados) : [];
    if (data.local) {
      for (const r of native) r.responsibleIds = (r.responsibleLabel || '').split(/[;,]/).map(n => n.trim()).filter(Boolean);
    }
    return prazosComPastaParaConsulta([...data.tasks, ...native], typeof state === 'undefined' ? [] : state.pastas);
  }

  function initialize(root, integrado, base) {
    let disposed = false;
    const listeners = new AbortController();
    const $ = (s) => root.querySelector(s),
      esc = (s) =>
        String(s ?? '').replace(
          /[&<>"']/g,
          (c) =>
            ({
              '&': '&amp;',
              '<': '&lt;',
              '>': '&gt;',
              '"': '&quot;',
              "'": '&#39;',
            })[c],
        );
    const day = (s) => (s ? s.split('-').reverse().join('/') : 'Não informado');
    const stamp = (s) =>
      s
        ? new Date(s).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
        : 'Nunca';
    let data = null,
      view = 'prazos',
      selected = null,
      page = 0,
      editing = false,
      population = [],
      size = 10,
      busy = false,
      reviewOnly = false,
      mostrarArquivadas = false,
      arquivadas = new Set(),
      arquivoDisponivel = false,
      refreshError = '';
    const options = (value, blank = true) =>
      `${blank ? '<option value="">Não informado</option>' : ''}${Object.entries(
        data.lawyers,
      )
        .map(
          ([id, name]) =>
            `<option value="${id}" ${value === id ? 'selected' : ''}>${name}</option>`,
        )
        .join('')}`;
    const actualToday = () =>
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
    const today = actualToday();
    function say(text, error = false) {
      $('#feedback').hidden = false;
      $('#feedback').classList.toggle('error', error);
      $('#feedback').textContent = text;
    }
    async function api(path, body) {
      if (!integrado) throw Error('Integração indisponível para este escritório.');
      const {
        data: { session },
      } = await db.auth.getSession();
      if (!session?.access_token)
        throw Error('Sua sessão do Legal Hub terminou. Entre novamente.');
      const r = await fetch(
        '/api/ng-prazos?path=' +
          encodeURIComponent(path.replace(/^\/api\//, '')),
        {
          method: body ? 'POST' : 'GET',
          headers: {
            Authorization: 'Bearer ' + session.access_token,
            ...(body ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(60000),
        },
      );
      const d = await r.json();
      if (!r.ok) {
        const e = Error(d.error || 'Falha na consulta.');
        e.status = r.status;
        throw e;
      }
      return d;
    }

    function selectedPeriod() {
      return intervaloFiltroPrazos($('#ngp-week').value, $('#ngp-day').value, actualToday());
    }
    function inPeriod(r, field = 'due') {
      return dataNoFiltroPrazos(r[field], selectedPeriod());
    }
    function matchesLaw(r, publication = false) {
      return correspondeResponsavelPrazo(r, $('#ngp-lawyer').value, data.user.id, publication);
    }
    function matchesSearch(r) {
      const q = $('#ngp-search').value.toLocaleLowerCase('pt-BR');
      return !q || [r.title, r.cnj || r.folderProcess, r.client, r.text, r.opposingParty, r.folderNumber]
        .some(value => String(value || '').toLocaleLowerCase('pt-BR').includes(q));
    }
    function renderTarefasDasIntimacoes() {
      const painel = $('#ngp-tarefas-intimacoes');
      painel.hidden = true;
      if (!integrado || view !== 'prazos' || typeof state === 'undefined') return;
      const idsDe = indiceResponsaveisPainel(state.usuarios);
      const tarefas = (state.tarefas || []).filter(t => {
        if (!t.intimacaoId || t.status === 'Concluída') return false;
        const pasta = state.pastas.find(p => p.id === t.pastaId);
        return matchesLaw({responsibleIds: idsDe(t.responsavel)}) &&
          (!t.dataLimite || inPeriod({due:t.dataLimite})) &&
          matchesSearch({title:t.titulo, text:t.descricao, client:pasta?.cliente, cnj:pasta?.processo});
      }).sort((a,b) => (a.dataLimite || '9999').localeCompare(b.dataLimite || '9999') || a.titulo.localeCompare(b.titulo));
      painel.hidden = !tarefas.length;
      $('#ngp-tarefas-rows').innerHTML = tarefas.map(t =>
        `<button type="button" class="row" data-tarefa-intimacao="${esc(t.id)}"><span>${t.dataLimite ? esc(day(t.dataLimite)) : 'Sem data'}</span><span><strong>${esc(t.titulo)}</strong><span class="who">${esc(t.responsavel)}</span></span><span class="badge">${esc(t.status)}</span></button>`
      ).join('');
    }
    function tabelaDePrazos(registros) {
      const cabecalhos = ['Pasta', 'Nº do processo', 'Partes', 'Providência', 'Data interna', 'Prazo final', 'Responsável', 'Situação'];
      const linhas = registros.map(r => {
        const id = esc(r.id);
        const processo = r.cnj || r.folderProcess;
        const responsavel = r.responsibleLabel || data.lawyers[r.lawyer];
        const sincronizacao = {pending: 'Sincronizando', uncertain: 'Conferindo resultado', conflict: 'Conflito a resolver'}[r.sync];
        const dataInterna = r.native ? r.internalDate : r.due;
        const vencido = dataInterna && dataInterna < actualToday() && r.phase !== 'Concluído';
        return `<tr data-open="${id}" class="${selected === r.id ? 'selecionado' : ''}">
          <td data-label="${cabecalhos[0]}">${r.folderNumber ? `<button type="button" class="table-link" data-folder="${esc(r.folderNumber)}" data-folder-id="${esc(r.folder_id)}" aria-label="Abrir pasta ${esc(r.folderNumber)}">${esc(r.folderNumber)}</button>` : '—'}</td>
          <td data-label="${cabecalhos[1]}" class="ngp-numero">${esc(processo || '—')}</td>
          <td data-label="${cabecalhos[2]}"><strong>${esc(r.client || '—')}</strong>${r.opposingParty && r.opposingParty !== '-' ? `<small>Contra ${esc(r.opposingParty)}</small>` : ''}</td>
          <td data-label="${cabecalhos[3]}"><button type="button" class="ngp-providencia" data-open="${id}" aria-expanded="${selected === r.id}" aria-controls="ngp-detail">${esc(r.title || 'Abrir prazo')}</button></td>
          <td data-label="${cabecalhos[4]}" class="ngp-data ${vencido ? 'risktext' : ''}">${dataInterna ? esc(day(dataInterna)) : '—'}</td>
          <td data-label="${cabecalhos[5]}" class="ngp-data">${r.final_due ? esc(day(r.final_due)) : '—'}</td>
          <td data-label="${cabecalhos[6]}">${esc(responsavel || 'Não informado')}</td>
          <td data-label="${cabecalhos[7]}"><span class="badge">${esc(r.phase)}</span>${sincronizacao ? `<small class="${r.sync === 'conflict' ? 'risktext' : ''}">${sincronizacao}</small>` : ''}</td>
        </tr>`;
      }).join('');
      return `<div class="table-scroll"><table class="ngp-tabela" aria-labelledby="ngp-list-title"><thead><tr>${cabecalhos.map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${linhas}</tbody></table></div>`;
    }
    function render() {
      if (!data) return;
      const period = $('#ngp-week').value, interval = selectedPeriod();
      $('#ngp-day').hidden = period !== 'dia';
      $('#period-label').textContent = period === 'all' ? 'Todo o histórico'
        : period === 'anteriores' ? 'Antes de hoje'
        : !interval ? 'Escolha uma data'
        : period === 'hoje' ? `Hoje · ${day(interval.inicio)}`
        : period === 'dia' ? day(interval.inicio)
        : `${day(interval.inicio)} a ${day(interval.fim)}`;
      for (const [mode, label] of [['atual','Esta semana'],['proxima','Próxima semana']]) {
        const range = intervaloFiltroPrazos(mode, '', actualToday());
        $(`#ngp-week option[value=${mode}]`).textContent = `${label} · ${day(range.inicio)}–${day(range.fim)}`;
      }
      root
        .querySelectorAll('button[data-view]')
        .forEach((b) =>
          b.setAttribute('aria-pressed', b.dataset.view === view),
        );
      renderTarefasDasIntimacoes();
      const tasks = consultaTasks(data, true).filter((r) => inPeriod(r) && matchesLaw(r) && matchesSearch(r));
      $('#ngp-open').textContent = tasks.filter(
        (r) => r.phase !== 'Concluído' && r.phase !== 'Cancelado',
      ).length;
      $('#ngp-done').textContent = tasks.filter(
        (r) => r.phase === 'Concluído',
      ).length;
      root.querySelector('[data-view=cancelados]').hidden = view !== 'cancelados' && !tasks.some(r => r.phase === 'Cancelado');
      $('#ngp-distributed').textContent = data.distributions.filter((r) =>
        inPeriod(r, 'filed_on') && matchesLaw(r) && matchesSearch(r),
      ).length;
      const reviews = (data.deadline_decisions || []).filter(
        (x) =>
          x.status === 'review' && !arquivadas.has(x.publication_id) &&
          !data.tasks.some(
            (t) =>
              t.publication_id === x.publication_id &&
              t.sync === 'synced' &&
              x.reason !==
                'Teor do ato mudou após o cálculo; conferir prazo existente, sem sobrescrever.',
          ),
      );
      $('#deadline-review').hidden = !data.meta.deadlines_error;
      $('#deadline-review').textContent = data.meta.deadlines_error ? 'Falha na rotina de prazos: ' + data.meta.deadlines_error : '';
      const agendaReviews = data.agenda_reviews || [];
      $('#agenda-duplicates').hidden = !agendaReviews.length;
      $('#agenda-duplicates').innerHTML = agendaReviews.length
        ? `<strong>${agendaReviews.length} possível(is) duplicidade(s) com o Claudinho.</strong> Nenhum segundo prazo foi criado. ${agendaReviews.map((r) => `<button class="btn-outline" data-agenda-review="${esc(r.source_id)}">Conferir ${esc(r.cnj)} · ${day(r.due)}</button>`).join(' ')}`
        : '';
      $('#sync-status').textContent = data.meta.agenda_error
        ? 'Claudinho: requer conferência'
        : `Claudinho · ${stamp(data.meta.agenda_last_success)}`;
      const backup = data.meta.backup_last_success;
      const backupAge = backup ? Date.now() - Date.parse(backup) : NaN;
      const backupOk = data.meta.backup_status === 'ok' && Number.isFinite(backupAge) && backupAge >= -300000 && backupAge <= 36 * 3600000;
      $('#backup-health').textContent = backupOk
        ? `Backup externo confirmado no OneDrive · ${stamp(backup)}. Cópia diária às 03h55.`
        : `Backup externo requer conferência.${backup ? ' Última cópia confirmada: ' + stamp(backup) + '.' : ' Ainda não há confirmação de cópia externa.'}`;
      $('#backup-health').classList.toggle('error', !backupOk);
      $('#ngp-title').textContent = {
        prazos: 'Prazos do escritório',
        concluidos: 'Trabalho concluído',
        cancelados: 'Prazos cancelados',
        intimacoes: 'Intimações',
        iniciais: 'Iniciais distribuídas',
      }[view];
      $('#ngp-list-title').textContent = {
        prazos: 'Prazos em aberto',
        concluidos: 'Baixas registradas',
        cancelados: 'Cancelamentos registrados',
        intimacoes: 'Publicações recebidas',
        iniciais: 'Distribuições confirmadas',
      }[view];
      let rows = [];
      const listaPrazos = ['prazos','concluidos','cancelados'].includes(view);
      if (listaPrazos) {
        const fase = {concluidos:'Concluído', cancelados:'Cancelado'}[view];
        rows = ordenarPrazosPorVencimento(
          tasks.filter(r => fase ? r.phase === fase : !['Concluído','Cancelado'].includes(r.phase)),
          $('#ngp-order').value);
      }
      $('#ngp-order-field').hidden = !listaPrazos;
      const botaoArquivo = $('#ngp-archive-filter');
      botaoArquivo.hidden = view !== 'intimacoes';
      botaoArquivo.disabled = !arquivoDisponivel;
      botaoArquivo.textContent = mostrarArquivadas ? 'Voltar às recebidas' : 'Minhas arquivadas';
      if (view === 'intimacoes' && mostrarArquivadas) $('#ngp-list-title').textContent = 'Publicações arquivadas por mim';
      if (view === 'intimacoes')
        rows = data.publications.filter(
          (r) =>
            arquivadas.has(r.id) === mostrarArquivadas && inPeriod(r, 'published') &&
            (!reviewOnly || reviews.some((x) => x.publication_id === r.id)),
        );
      if (view === 'iniciais')
        rows = data.distributions.filter((r) => inPeriod(r, 'filed_on'));
      rows = rows.filter((r) => matchesSearch(r) && matchesLaw(r, view === 'intimacoes'));
      population = rows;
      $('#export-tasks').hidden = !listaPrazos;
      $('#export-tasks').disabled = !rows.length;
      const pages = Math.max(1, Math.ceil(rows.length / size));
      page = Math.min(page, pages - 1);
      $('#ngp-count').textContent =
        `${rows.length} registro${rows.length === 1 ? '' : 's'}`;
      $('#ngp-pager').hidden = pages <= 1;
      $('#ngp-page').textContent = `${page + 1} de ${pages}`;
      root.querySelector('[data-page=prev]').disabled = page === 0;
      root.querySelector('[data-page=next]').disabled = page >= pages - 1;
      const pagina = rows.slice(page * size, (page + 1) * size);
      if (!pagina.length) {
        $('#ngp-rows').innerHTML = '<p class="empty">Nenhum registro neste filtro.</p>';
      } else if (listaPrazos) {
        $('#ngp-rows').innerHTML = tabelaDePrazos(pagina);
      } else {
        $('#ngp-rows').innerHTML = pagina
            .map((r) => {
              const pub = view === 'intimacoes',
                linked =
                  pub && data.tasks.find((t) => t.publication_id === r.id),
                decision =
                  pub &&
                  (data.deadline_decisions || []).find(
                    (d) => d.publication_id === r.id,
                  ),
                date = r.due || r.published || r.filed_on;
              return `<button class="row" data-open="${esc(r.id)}" aria-pressed="${selected === r.id}" aria-label="Abrir ${esc(r.cnj || r.title || r.client)}"><div><strong>${day(date)}</strong><span class="small muted">${pub ? 'Disponibilização' : 'Distribuição'}</span></div><div><strong class="process">${esc(r.client || r.cnj || r.title)}</strong><p class="small">${esc(pub ? r.text.slice(0, 140) + '…' : r.cnj)}</p><p class="who">${esc(pub ? r.lawyers.map((x) => data.lawyers[x]).join(', ') : r.responsibleLabel || data.lawyers[r.lawyer] || 'Responsável não informado')}</p></div><div class="state"><span class="badge">${esc(pub ? (decision?.status === 'review' ? 'Conferir prazo' : !r.active ? 'Cancelada — conferir' : r.version > 1 ? 'Atualizada — conferir' : linked ? 'Prazo vinculado' : r.communication_count > 1 ? r.communication_count + ' comunicações · conferir' : 'A conferir') : 'Distribuída')}</span>${r.sync && r.sync !== 'synced' ? `<p class="small ${r.sync === 'conflict' ? 'risktext' : ''}">${esc({ pending: 'Sincronizando', uncertain: 'Conferindo resultado', conflict: 'Conflito a resolver' }[r.sync])}</p>` : ''}</div></button>`;
            })
            .join('');
      }
      const recibos = Object.entries(data.lawyers).filter(([id]) => data.meta['djen_report_' + id]);
      $('#ngp-note').hidden = view !== 'intimacoes' || !recibos.length;
      $('#ngp-note').textContent = view === 'intimacoes' && recibos.length
        ? 'Últimos recibos: ' + recibos.map(([id, nome]) => nome + ' ' + stamp(data.meta['djen_report_' + id])).join(' · ')
        : '';
      if (!editing) detail();
    }
    async function detail() {
      const area = $('#ngp-detail');
      const r = (
        view === 'intimacoes'
          ? data.publications
          : view === 'iniciais'
            ? data.distributions
            : consultaTasks(data, true)
      ).find((x) => x.id === selected);
      area.hidden = !r;
      $('#ngp-workspace').classList.toggle('has-detail', !!r);
      if (!r) return;
      const header = `<div class="detail-top"><h2>${view === 'intimacoes' ? 'Conferir intimação' : view === 'iniciais' ? 'Distribuição' : 'Detalhes do prazo'}</h2><button data-close aria-label="Fechar detalhes">✕</button></div>`;
      if (r.native) {
        area.innerHTML = header + `<h3>${esc(r.client || r.title)}</h3><p>${esc(r.title)} · ${day(r.due)}</p><p>${esc(r.responsibleLabel)}</p><h3>Observações</h3><p style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(r.text || 'Sem observações.')}</p><button class="btn-outline" data-edit-native="${esc(r.nativeId)}">Editar prazo</button>`;
        return;
      }
      if (view === 'intimacoes') {
        area.dataset.pubVersion = r.version;
        const decision = (data.deadline_decisions || []).find(
          (d) => d.publication_id === r.id,
        );
        const linked = data.tasks.find((t) => t.publication_id === r.id),
          matches = data.tasks.filter((t) => t.cnj === r.cnj);
        area.innerHTML =
          header +
          `${decision ? `<div class="notice">${esc(explicarConferenciaPrazo(decision.reason))}${decision.status === 'created' ? ` Meta interna: ${day(JSON.parse(decision.plan_json).due)}. Prazo final: ${JSON.parse(decision.plan_json).final_due ? day(JSON.parse(decision.plan_json).final_due) : 'não inferido; conferir'}. Comarca: ${esc(JSON.parse(decision.plan_json).city)}.` : ''}</div>` : ''}<p class="process">${esc(r.cnj)}</p><p class="small muted">Disponibilização DJEN: ${day(r.published)}</p><p class="pubtext">${esc(r.text)}</p><details><summary>Comunicações originais (${r.communication_count})</summary><div id="originals">Carregando…</div></details>${linked ? `<p class="data">Prazo vinculado: ${esc(linked.title)} · ${day(linked.due)}</p>` : `<form id="link-form"><label class="field">Vincular a prazo existente<select name="task_id" required><option value="">Selecione um prazo do processo</option>${matches.map((t) => `<option value="${t.id}">${esc(t.title)} · ${day(t.due)}</option>`).join('')}</select></label>${r.communication_count > 1 ? '<label class="check"><input name="confirmed_group" type="checkbox" required>Conferi que as comunicações agrupadas correspondem ao mesmo ato.</label>' : ''}<div class="actions"><button class="btn-primary" ${matches.length ? '' : 'disabled'}>Confirmar vínculo</button><button class="btn-outline" type="button" data-create-task>Cadastrar novo prazo</button></div></form><div id="new-task"></div>`}`;
        const ato = window.caixaDeIntimacoes?.().find(i => i.publicacaoVps === r.id);
        if (mostrarArquivadas || !r.active || ato?.prazoNativo || ato?.status === 'prazo_agendado' || ato?.status === 'cumprida') {
          area.querySelector('#link-form')?.remove();
          const prazo = ato?.prazoNativo && state.prazos.find(p => r.recibos.includes(String(p.intimacaoId)));
          if (prazo && !linked) area.insertAdjacentHTML('beforeend', `<p class="data">Prazo vinculado: ${esc(prazo.descricao || prazo.tipo || 'Prazo')} · ${esc(day(prazo.prazoFatal || prazo.prazo))}</p>`);
        }
        area.insertAdjacentHTML('beforeend', `<button type="button" class="btn-outline" data-arquivar-publicacao="${esc(r.id)}" ${arquivoDisponivel ? '' : 'disabled'}>${mostrarArquivadas ? 'Restaurar na minha lista' : 'Arquivar na minha lista'}</button>`);
        try {
          const source = await api('/api/originals/' + r.id);
          if (!disposed && selected === r.id && $('#originals'))
            $('#originals').innerHTML = source.originals
              .map(
                (x) =>
                  `<p class="small data">${esc(x.id)} · Nº ${esc(x.number)}<br>${esc(x.text)}</p>`,
              )
              .join('');
        } catch (e) {
          if (!disposed && selected === r.id) say(e.message, true);
        }
        return;
      }
      if (view === 'iniciais') {
        const [distribuicao] = prazosComPastaParaConsulta([r], state.pastas);
        const linkPasta = distribuicao.folderNumber
          ? `<button type="button" class="btn-outline" data-folder="${esc(distribuicao.folderNumber)}" data-folder-id="${esc(distribuicao.folder_id)}">Abrir pasta ${esc(distribuicao.folderNumber)}</button>`
          : '';
        area.innerHTML =
          header +
          `<h3>${esc(r.client)}</h3><p class="process">${esc(r.cnj)}</p>${linkPasta}<p class="data">Distribuída em ${day(r.filed_on)}<br>${esc(data.lawyers[r.lawyer])}</p><p class="data">${esc(r.evidence)}</p><p>${esc(r.note)}</p><p class="small muted">Registrado por ${esc(data.lawyers[r.actor] || r.actor)} · ${stamp(r.created)}</p>`;
        return;
      }
      area.innerHTML =
        header +
        `<p class="process">${esc(r.cnj || r.source_id || 'Prazo')}</p>${r.phase === 'Concluído' ? `<form id="responsibility-form"><label class="field">Advogado responsável<select name="lawyer">${options(r.lawyer)}</select></label><button class="btn-outline" ${r.sync !== 'synced' ? 'disabled' : ''}>Salvar responsável</button></form>` : ''}<form id="task-form"><label class="field">Cliente<input name="client" value="${esc(r.client)}"></label><label class="field">Providência<textarea name="title" required>${esc(r.title)}</textarea></label><label class="field">Advogado responsável<select name="lawyer">${options(r.lawyer)}</select></label><label class="field">Data interna<input type="date" name="due" value="${r.due}" required></label><label class="field">Prazo final<input type="date" name="final_due" value="${r.final_due}"></label><label class="field">Situação<select name="phase" ${r.phase === 'Concluído' ? 'disabled' : ''}>${['Pendente', 'Em elaboração', 'Aguardando protocolo', ...(r.phase === 'Concluído' ? ['Concluído'] : [])].map((x) => `<option ${r.phase === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label><label class="field">Motivo da alteração<input name="reason" required minlength="3"></label><div class="actions"><button class="btn-primary" ${r.phase === 'Concluído' || r.sync !== 'synced' ? 'disabled' : ''}>Salvar alteração</button><button class="btn-outline" type="button" data-complete ${r.sync !== 'synced' ? 'disabled' : ''}>${r.phase === 'Concluído' ? 'Reabrir prazo' : 'Dar baixa'}</button></div></form><div id="completion"></div>${filingDetail(r)}${r.sync === 'conflict' ? '<div class="actions"><button class="btn-outline" type="button" data-resolve>Usar registro atual do Claudinho</button></div>' : ''}<div class="history"><h3>Histórico</h3><div id="history">Carregando…</div></div>`;
      if (r.folder_id || r.observations) {
        const pasta = state.pastas.find(p=>p.id===r.folder_id);
        area.querySelector('.process').insertAdjacentHTML('afterend',
          (pasta ? `<button class="btn-outline" data-folder="${esc(pasta.numero)}" data-folder-id="${esc(pasta.id)}">Abrir pasta ${esc(pasta.numero)}</button>` : '') +
          (r.observations ? `<p class="data"><strong>Observações</strong><br>${esc(r.observations)}</p>` : ''));
      }
      const parceiros = (r.responsibleIds || []).filter(id => id !== r.lawyer);
      if (parceiros.length) area.querySelector('#task-form [name=lawyer]').parentElement.insertAdjacentHTML('afterend',
        `<p class="small">Corresponsáveis: ${parceiros.map(id => esc(data.lawyers[id])).join(', ')}</p>`);
      if (data.user.perfil === 'advogado' && !(data.user.id === 'lucca' && (r.responsibleIds || [r.lawyer]).includes('lucca')))
        area
          .querySelectorAll(
            '#task-form input[name=due],#task-form input[name=final_due]',
          )
          .forEach((el) => {
            el.readOnly = true;
            el.title = 'Seu perfil não permite alterar as datas deste prazo.';
          });
      area.dataset.version = r.version;
      try {
        const h = await api('/api/history/' + r.id);
        if (!disposed && selected === r.id && $('#history'))
          $('#history').innerHTML = h.history
            .map(
              (x) =>
                `<p class="small muted">${esc(data.lawyers[x.actor] || x.actor)} · ${stamp(x.created)}<br>${esc(x.reason)}</p>`,
            )
            .join('');
      } catch (e) {
        if (!disposed && selected === r.id) say(e.message, true);
      }
    }

    function filingFields(r) {
      return `<fieldset class="filing-fields"><legend>Registrar protocolo no tribunal (separado da baixa)</legend><label class="field">Quem protocolou<select name="filed_by">${options(r.lawyer || data.user.id, false)}</select></label><label class="field">Data do protocolo<input name="filed_on" type="date" max="${actualToday()}" value="${actualToday()}"></label><label class="field">Número ou referência do comprovante<textarea name="filing_evidence"></textarea></label><label class="check"><input type="checkbox" name="filing_confirmed">Confirmei o protocolo no tribunal.</label></fieldset>`;
    }
    function filingDetail(r) {
      const f = (data.filings || []).find((x) => x.task_id === r.id);
      if (f)
        return `<div class="data"><h3>Protocolo confirmado</h3><p>${esc(data.lawyers[f.lawyer])} · ${day(f.filed_on)}</p><p>${esc(f.evidence)}</p><p class="small muted">Registrado por ${esc(data.lawyers[f.actor] || f.actor)}</p></div>`;
      return r.phase === 'Concluído' && r.sync === 'synced'
        ? `<form id="filing-form">${filingFields(r)}<button class="btn-primary">Registrar protocolo confirmado</button></form>`
        : '';
    }
    function agendaReviewForm(id) {
      const r = (data.agenda_reviews || []).find((x) => x.source_id === id);
      if (!r) return;
      editing = true;
      selected = null;
      $('#ngp-detail').hidden = false;
      $('#ngp-workspace').classList.add('has-detail');
      $('#ngp-detail').innerHTML =
        `<div class="detail-top"><h2>Conferir possível duplicidade</h2><button data-close aria-label="Fechar detalhes">✕</button></div><p>Recebido do Claudinho: <strong>${esc(r.title)}</strong> · ${day(r.due)}</p><p class="small muted">Não foi criado outro prazo. Compare o ato e a providência; o número do processo sozinho não confirma duplicidade.</p><form id="agenda-review-form"><input type="hidden" name="source_id" value="${esc(r.source_id)}"><input type="hidden" name="fingerprint" value="${esc(r.fingerprint)}"><label class="field">Resultado<select name="decision" required><option value="same">É o mesmo prazo já registrado</option><option value="different">É outro ato; manter os dois prazos</option></select></label><label class="field">Prazo já registrado<select name="task_id">${r.candidates
          .map((id) => data.tasks.find((t) => t.id === id))
          .filter(Boolean)
          .map(
            (t) =>
              `<option value="${esc(t.id)}">${esc(t.title)} · ${day(t.due)} · ${esc(t.phase)}</option>`,
          )
          .join(
            '',
          )}</select></label><label class="field">Motivo da conferência<textarea name="reason" required minlength="3"></textarea></label><label class="check"><input name="confirmed" type="checkbox" required>Conferi o ato e a providência.</label><button class="btn-primary">Confirmar comparação</button></form>`;
    }

    function atualizarPastasDoCliente(form, origem = null) {
      const normalizar = (valor) => String(valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
      const consulta = normalizar(form.elements.client.value);
      const pastas = origem ? [origem] : consulta ? state.pastas.filter(p => ['ativo','ativa'].includes(normalizar(p.status)) && normalizar(p.cliente).includes(consulta)) : [];
      const processo = form.elements.cnj;
      if (processo && processo.value === processo.dataset.daPasta) processo.value = '';
      if (processo) delete processo.dataset.daPasta;
      const seletor = form.elements.folder_id;
      seletor.innerHTML = '<option value="">Sem vínculo</option>' + pastas.map(p =>
        `<option value="${esc(p.id)}">${esc([p.numero,p.cliente,p.servico,p.processo].filter(Boolean).join(' · '))}</option>`).join('');
      seletor.parentElement.hidden = !pastas.length;
    }

    function camposNovoPrazo() {
      const principal = data.lawyers[data.user.id] ? data.user.id : Object.keys(data.lawyers)[0];
      const parceiros = Object.entries(data.lawyers).map(([id, nome]) =>
        `<label class="check" ${id === principal ? 'hidden' : ''}><input type="checkbox" name="co_lawyer" value="${esc(id)}" ${id === principal ? 'disabled' : ''}>${esc(nome)}</label>`).join('');
      return `<label class="field">Responsável principal<select name="lawyer" required>${options(principal, false)}</select></label>
        <fieldset class="ngp-parceiros"><legend>Corresponsáveis (opcional)</legend>${parceiros}</fieldset>
        <label class="field">Contagem do prazo<select name="contagem">
          <option value="">Informar data fatal manualmente</option>
          ${[5,10,15,30].map(d => `<option value="${d}">${d} dias</option>`).join('')}
          <option value="outro">Outra quantidade de dias</option></select></label>
        <label class="field" hidden>Quantidade de dias<input name="quantidade" type="number" min="1" max="3650" step="1" disabled></label>
        <label class="field" hidden>Data inicial (excluída da contagem)<input name="inicio" type="date" disabled></label>
        <label hidden class="check"><input type="checkbox" name="uteis" checked disabled>Contar somente dias úteis</label>
        <small class="muted" data-calendario hidden></small>
        <label class="field">Data fatal<input name="final_due" type="date"></label>
        <label class="field">Data interna<input name="due" type="date" required></label>`;
    }

    function atualizarContagem(form) {
      const {contagem, quantidade, inicio, uteis, final_due, due} = form.elements;
      const automatica = Boolean(contagem.value);
      for (const [campo, mostrar] of [[inicio, automatica], [uteis, automatica], [quantidade, contagem.value === 'outro']]) {
        campo.disabled = !mostrar;
        campo.parentElement.hidden = !mostrar;
        campo.required = mostrar && campo !== uteis;
      }
      final_due.readOnly = automatica;
      const nota = form.querySelector('[data-calendario]');
      nota.hidden = !automatica;
      if (automatica) {
        nota.textContent = uteis.checked
          ? 'Calendário nacional com recesso forense. Para feriados locais ou suspensões da vara, confira e use a data manual.'
          : 'Dias corridos, incluindo fins de semana e feriados.';
        final_due.value = window.PrazoJuridico.vencimentoManual(inicio.value, contagem.value === 'outro' ? quantidade.value : contagem.value, uteis.checked);
      }
      inicio.setCustomValidity(automatica && inicio.value && (contagem.value !== 'outro' || quantidade.validity.valid) && !final_due.value ? 'Confira a data inicial e a quantidade de dias.' : '');
      due.max = final_due.value || '';
    }

    function manualTaskForm(pasta) {
      view = 'prazos';
      selected = null;
      editing = true;
      render();
      $('#ngp-detail').hidden = false;
      $('#ngp-workspace').classList.add('has-detail');
      $('#ngp-detail').innerHTML =
        `<div class="detail-top"><h2>Novo prazo</h2><button data-close aria-label="Fechar detalhes">✕</button></div><form id="manual-task-form"><label class="field">Cliente<input name="client" list="ngp-clientes" autocomplete="off"></label><datalist id="ngp-clientes">${[...new Set(state.pastas.filter(p=>p.cliente).map(p=>p.cliente))].map(nome=>`<option value="${esc(nome)}"></option>`).join('')}</datalist><label class="field" hidden>Pasta do cliente (opcional)<select name="folder_id"><option value="">Sem vínculo</option></select></label><label class="field">Processo (opcional)<input name="cnj" maxlength="200" placeholder="Número CNJ ou administrativo da pasta"></label><label class="field">Providência<input name="title" placeholder="Ex.: Apresentar manifestação urgente" required maxlength="400"></label>${camposNovoPrazo()}<label class="field">Observações (opcional)<textarea name="reason" maxlength="1000"></textarea></label><button class="btn-primary">Salvar novo prazo</button></form>`;
      if (pasta) {
        const form = $('#manual-task-form');
        form.elements.client.value = pasta.cliente || '';
        atualizarPastasDoCliente(form, pasta);
        form.elements.folder_id.value = pasta.id;
        form.elements.cnj.value = pasta.processo || '';
        form.elements.cnj.dataset.daPasta = form.elements.cnj.value;
      }
    }

    function distributionForm() {
      $('#ngp-detail').hidden = false;
      $('#ngp-workspace').classList.add('has-detail');
      editing = true;
      selected = null;
      $('#ngp-detail').innerHTML =
        `<div class="detail-top"><h2>Registrar distribuição</h2><button data-close aria-label="Fechar detalhes">✕</button></div><form id="distribution-form"><label class="field">Cliente<input name="client" required></label><label class="field">Quem protocolou a inicial<select name="lawyer" required>${options(data.user.id, false)}</select></label><label class="field">Número do processo<input name="cnj" maxlength="200" placeholder="Número CNJ ou administrativo da pasta" required></label><label class="field">Data da distribuição<input name="filed_on" type="date" max="${actualToday()}" value="${actualToday()}" required></label><label class="field">Protocolo ou referência do comprovante<textarea name="evidence" required></textarea></label><label class="field">Observação<textarea name="note"></textarea></label><label class="check"><input name="confirmed" type="checkbox" required>Confirmei a distribuição no tribunal.</label><button class="btn-primary">Registrar distribuição</button></form>`;
    }
    const tabelaArquivo = 'publicacoes_arquivadas_usuario';
    async function lerArquivo() {
      const ids = new Set();
      let ultimo;
      do {
        let query = db.from(tabelaArquivo).select('publicacao_id').eq('empresa_id', OFFICE)
          .eq('usuario_id', state.user.id).order('publicacao_id').limit(500);
        if (ultimo) query = query.gt('publicacao_id', ultimo);
        const {data: linhas, error} = await query;
        if (error) throw error;
        for (const linha of linhas) ids.add(linha.publicacao_id);
        ultimo = linhas.length === 500 && linhas.at(-1).publicacao_id;
      } while (ultimo);
      return ids;
    }
    let refreshSequence = 0;
    let destinosAte = 0, leiturasEmCurso = 0, ultimaLeitura = 0;
    async function refresh() {
      const seq = ++refreshSequence;
      leiturasEmCurso++;
      ultimaLeitura = Date.now();
      try {
        const primeira = seq === 1 && base && typeof lerIdsArquivadosDJEN === 'function';
        const [next, completa, arquivoGeral] = await Promise.all([api('/api/state'), base,
          primeira ? lerIdsArquivadosDJEN(OFFICE).catch(() => null) : null]);
        if (disposed || seq !== refreshSequence) return;
        const indice = completa && arquivoGeral && _indiceRecursal.empresaId === OFFICE
          ? indiceInicialDJEN(state.pastas, _indiceRecursal.linhas, state.intimacoes, arquivoGeral) : null;
        const consultar = async publicacoes => indice ? indice(publicacoes) : consultarDestinosDJEN(OFFICE,publicacoes);
        // Pasta e arquivo pessoal são consultas independentes. Uma falha nunca
        // entrega um mapa de destinos parcial nem apaga a última leitura válida.
        const recibos = JSON.stringify(next.publications.map(p => [p.cnj,p.recibos]));
        const reutilizar = fonteIntimacoes?.recibos === recibos && Date.now() < destinosAte;
        const dia = actualToday();
        const recentes = !fonteIntimacoes ? next.publications.filter(p => p.published === dia) : [];
        const porEtapas = recentes.length > 0 && recentes.length < next.publications.length;
        const consulta = typeof consultarDestinosDJEN !== 'function' || reutilizar ? null
          : consultar(porEtapas ? recentes : next.publications).catch(() => null);
        let erroArquivo = false;
        try {
          const ids = next.publications.length || next.deadline_decisions?.length ? await lerArquivo() : new Set();
          if (disposed || seq !== refreshSequence) return;
          arquivadas = ids;
        } catch {
          if (disposed || seq !== refreshSequence) return;
          erroArquivo = true;
        }
        arquivoDisponivel = !erroArquivo;
        $('#ngp-archive-error').hidden = !erroArquivo;
        data = next;
        const aviso = $('#distribution-warning');
        aviso.textContent = next.distribution_warning || '';
        aviso.hidden = !aviso.textContent;
        dashboardData = next;
        dashboardError = '';
        dashboardUpdatedAt = new Date().toISOString();
        if (refreshError && $('#feedback').textContent === refreshError)
          $('#feedback').hidden = true;
        refreshError = '';
        render();
        window.renderDashboard?.();
        if (typeof state !== 'undefined' && state.currentPastaId) {
          window.renderPrazosNaPasta?.();
          window.renderSolicitacoesNaPasta?.();
        }
        window.renderNavBadges?.();
        if (typeof consultarDestinosDJEN === 'function') {
          try {
            const destinos = reutilizar ? fonteIntimacoes.destinos : await consulta;
            if (!destinos) throw Error('Consulta incompleta dos destinos.');
            if (disposed || seq !== refreshSequence) return;
            if (porEtapas) {
              // Nunca substitui uma caixa completa por uma parcial em atualizações.
              fonteIntimacoes = {dados:{...next, publications:recentes}, destinos, arquivadas, diaParcial:dia};
              erroIntimacoes = 'Carregando intimações anteriores… Mostrando as de hoje.';
              window.renderDashboard?.();
              window.renderIntimacoesAba?.();
              if (indice) await new Promise(resolve => setTimeout(resolve, 0));
              if (disposed || seq !== refreshSequence) return;
              const anteriores = await consultar(next.publications.filter(p => p.published !== dia));
              if (disposed || seq !== refreshSequence) return;
              for (const [id, destino] of anteriores) destinos.set(id, destino);
            }
            const marca = JSON.stringify([next.publications.map(p => [p.id,p.updated,p.recibos]), [...destinos], next.deadline_decisions, [...arquivadas],
              next.tasks.filter(t => t.publication_id).map(t => [t.id,t.version,t.sync])]);
            const mudou = marca !== fonteIntimacoes?.marca;
            const avisoAnterior = erroIntimacoes;
            if (!reutilizar) destinosAte = Date.now() + 60000;
            fonteIntimacoes = {dados:next, destinos, arquivadas, marca, recibos};
            erroIntimacoes = erroArquivo ? 'O arquivo pessoal está indisponível. Confira novamente antes de arquivar.' : '';
            if (mudou || avisoAnterior !== erroIntimacoes) window.renderDashboard?.();
            if (mudou && state.currentPastaId && document.getElementById('view-pastas')?.classList.contains('is-active'))
              window.carregarAndamentosCNJ?.(state.currentPastaId);
          } catch {
            if (disposed || seq !== refreshSequence) return;
            erroIntimacoes = 'Não foi possível atualizar as publicações da VPS. Exibindo os dados disponíveis.';
            window.renderDashboard?.();
          }
          window.renderIntimacoesAba?.();
        }
      } catch (e) {
        if (!disposed && seq === refreshSequence) {
          erroIntimacoes = 'Publicações da VPS indisponíveis. Exibindo os dados disponíveis.';
          window.renderIntimacoesAba?.();
          refreshError = e.message;
          dashboardError = e.message;
          say(e.message, true);
          window.renderDashboard?.();
        }
      } finally {
        leiturasEmCurso--;
      }
    }
    root.addEventListener('input', (e) => {
      if (['contagem','quantidade','inicio','uteis','final_due'].includes(e.target.name) && e.target.form?.elements.contagem) atualizarContagem(e.target.form);
      if (e.target.matches('#manual-task-form input[name=client]')) atualizarPastasDoCliente(e.target.form);
      if (e.target.closest('#ngp-detail')) editing = true;
    }, {signal:listeners.signal});
    root.addEventListener('change', (e) => {
      const form = e.target.form;
      if (form?.elements.contagem && ['contagem','quantidade','inicio','uteis','final_due'].includes(e.target.name)) atualizarContagem(form);
      if (form?.elements.contagem && e.target.name === 'lawyer') {
        for (const box of form.querySelectorAll('[name=co_lawyer]')) {
          box.disabled = box.value === e.target.value;
          box.parentElement.hidden = box.disabled;
          if (box.disabled) box.checked = false;
        }
      }
      if (e.target.matches('#manual-task-form select[name=folder_id]')) {
        const pasta = state.pastas.find(p=>p.id===e.target.value);
        const processo = form.elements.cnj;
        if (!processo.value || processo.value === processo.dataset.daPasta) {
          processo.value = pasta?.processo || '';
          processo.dataset.daPasta = processo.value;
        }
        if (pasta) form.elements.client.value = pasta.cliente;
      }
      if (e.target.closest('#ngp-detail')) editing = true;
    }, {signal:listeners.signal});
    function abrirLista(destino) {
      view = destino;
      mostrarArquivadas = false;
      reviewOnly = false;
      selected = null;
      editing = false;
      page = 0;
      render();
    }
    const modalPublicacao = document.getElementById('detalhe-publicacao-djen');
    let posicaoDoPainel = null;
    function devolverPainel() {
      if (!posicaoDoPainel) return;
      posicaoDoPainel.replaceWith(root);
      posicaoDoPainel = null;
      abrirLista('prazos');
      window.renderIntimacoesAba?.();
    }
    modalPublicacao?.addEventListener('close', devolverPainel, {signal:listeners.signal});
    abrirPublicacao = id => {
      if (!data?.publications.some(p => p.id === id) || !modalPublicacao) return false;
      if (!posicaoDoPainel) {
        document.body.append(modalPublicacao);
        posicaoDoPainel = document.createComment('prazos');
        root.before(posicaoDoPainel);
        modalPublicacao.append(root);
      }
      view = 'intimacoes';
      mostrarArquivadas = arquivadas.has(id);
      editing = false;
      selected = id;
      root.hidden = false;
      $('#feedback').hidden = true;
      detail();
      if (!modalPublicacao.open) modalPublicacao.showModal();
      return true;
    };
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button, tr[data-open]');
      if (!b || b.disabled) return;
      if (b.id === 'ngp-archive-filter') {
        mostrarArquivadas = !mostrarArquivadas;
        reviewOnly = false;
        selected = null;
        editing = false;
        page = 0;
        render();
        return;
      }
      if (b.dataset.arquivarPublicacao) {
        const id = b.dataset.arquivarPublicacao;
        if (busy || !arquivoDisponivel || view !== 'intimacoes' || selected !== id) return;
        const restaurar = arquivadas.has(id);
        busy = true;
        b.disabled = true;
        ++refreshSequence;
        try {
          const chave = {empresa_id: OFFICE, usuario_id: state.user.id, publicacao_id: id};
          const tabela = db.from(tabelaArquivo);
          const {error} = restaurar ? await tabela.delete().match(chave)
            : await tabela.upsert(chave, {ignoreDuplicates:true});
          if (error) throw error;
          if (disposed) return;
          if (restaurar) arquivadas.delete(id);
          else arquivadas.add(id);
          selected = null;
          editing = false;
          render();
          if (fonteIntimacoes) fonteIntimacoes.arquivadas = arquivadas;
          if (modalPublicacao?.open) modalPublicacao.close();
          window.renderIntimacoesAba?.();
          say(restaurar ? 'Publicação restaurada na sua lista.' : 'Publicação arquivada na sua lista.');
        } catch {
          if (!disposed) say('Não foi possível salvar a alteração no seu arquivo. Tente novamente.', true);
          b.disabled = false;
        } finally {
          busy = false;
        }
        return;
      }
      if (b.id === 'export-tasks') {
        const campos = ['Pasta','Processo','Cliente','Parte contrária','Providência','Data interna','Prazo final','Responsável','Situação'];
        const registros = population.map(r => {
          const interna = r.native ? r.internalDate : r.due;
          const valores = [r.folderNumber, r.cnj || r.folderProcess, r.client, r.opposingParty, r.title,
            interna && day(interna), r.final_due && day(r.final_due), r.responsibleLabel || data.lawyers[r.lawyer], r.phase];
          return Object.fromEntries(campos.map((campo,i) => [campo, valores[i]]));
        });
        exportarCSV(registros, campos.map(key => ({key, label:key})), 'prazos_' + actualToday() + '.csv');
        return;
      }
      if (b.dataset.tarefaIntimacao) { abrirModalNovaTarefa(b.dataset.tarefaIntimacao); return; }
      if (b.hasAttribute('data-review-only')) {
        view = 'intimacoes';
        reviewOnly = true;
        mostrarArquivadas = false;
        $('#ngp-week').value = 'all';
        selected = null;
        editing = false;
        page = 0;
        render();
      } else if (b.dataset.agendaReview)
        agendaReviewForm(b.dataset.agendaReview);
      else if (b.id === 'add-task') window.NGPrazos.novoPrazo();
      else if (b.dataset.view) {
        window.historicoHub?.antes();
        abrirLista(b.dataset.view);
      } else if (b.dataset.folder) {
        navegarPara('pastas');
        abrirPasta(b.dataset.folder, b.dataset.folderId);
      } else if (b.dataset.editNative) {
        abrirModalNovoPrazo(b.dataset.editNative);
      } else if (b.dataset.open) {
        selected = b.dataset.open;
        editing = false;
        render();
      } else if (b.hasAttribute('data-close')) {
        if (modalPublicacao?.open) { modalPublicacao.close(); return; }
        selected = null;
        editing = false;
        render();
      } else if (b.dataset.page) {
        page += b.dataset.page === 'next' ? 1 : -1;
        selected = null;
        editing = false;
        render();
      } else if (b.hasAttribute('data-create-task')) {
        editing = true;
        $('#new-task').innerHTML =
          `<form id="new-task-form" class="field"><h3>Novo prazo desta intimação</h3><label class="field">Cliente<input name="client"></label><label class="field">Providência<input name="title" required></label>${camposNovoPrazo()}${data.publications.find((p) => p.id === selected)?.communication_count > 1 ? '<label class="check"><input name="confirmed_group" type="checkbox" required>Conferi que as comunicações agrupadas correspondem ao mesmo ato.</label>' : ''}<button class="btn-primary">Cadastrar prazo conferido</button></form>`;
      } else if (b.hasAttribute('data-resolve')) {
        const r = data.tasks.find((t) => t.id === selected);
        if (
          !confirm(
            'Adotar a data e a situação atuais do Claudinho? O histórico da alteração local será preservado.',
          )
        )
          return;
        try {
          await api('/api/tasks/resolve', {
            id: r.id,
            source_id: r.source_id,
            version: r.version,
            request_id: crypto.randomUUID(),
          });
          editing = false;
          selected = null;
          await refresh();
          say('Conflito resolvido usando o registro atual do Claudinho.');
        } catch (e) {
          say(e.message, true);
        }
      } else if (b.id === 'add-distribution') distributionForm();
      else if (b.id === 'sync-now') {
        try {
          await api('/api/sync', {});
          say(
            'Consulta solicitada. O painel será atualizado após a conferência.',
          );
        } catch (e) {
          say(e.message, true);
        }
      } else if (b.hasAttribute('data-complete')) {
        editing = true;
        const r = data.tasks.find((x) => x.id === selected);
        $('#completion').innerHTML =
          `<form id="completion-form" class="field"><h3>${r.phase === 'Concluído' ? 'Reabrir prazo' : 'Confirmar cumprimento'}</h3><label class="field">Motivo<input name="reason" required minlength="3"></label><button class="btn-primary">${r.phase === 'Concluído' ? 'Confirmar reabertura' : 'Confirmar baixa'}</button></form>`;
      }
    }, {signal:listeners.signal});
    root.addEventListener('submit', async (e) => {
      if (e.target.action?.endsWith('/logout')) return;
      e.preventDefault();
      if (busy) return;
      const f = e.target,
        campos = new FormData(f),
        v = Object.fromEntries(campos);
      if (f.id === 'manual-task-form' || f.id === 'new-task-form') {
        v.co_lawyers = campos.getAll('co_lawyer').filter(id => id !== v.lawyer);
        for (const campo of ['co_lawyer','contagem','quantidade','inicio','uteis']) delete v[campo];
      }
      let path, payload;
      const r = data.tasks.find((x) => x.id === selected);
      if (f.id === 'agenda-review-form') {
        path = '/api/agenda/review';
        payload = { ...v, confirmed: v.confirmed === 'on' };
      } else if (f.id === 'manual-task-form') {
        path = '/api/tasks/manual';
        payload = { ...v };
      } else if (f.id === 'filing-form') {
        path = '/api/filings';
        payload = {
          ...v,
          task_id: r.id,
          version: Number($('#ngp-detail').dataset.version),
          filing_confirmed: v.filing_confirmed === 'on',
        };
      } else if (f.id === 'responsibility-form') {
        path = '/api/tasks/update';
        payload = {
          ...v,
          id: r.id,
          version: Number($('#ngp-detail').dataset.version),
          action: 'metadata',
          reason: 'Responsável atualizado no painel',
        };
      } else if (f.id === 'task-form') {
        path = '/api/tasks/update';
        payload = {
          ...v,
          id: r.id,
          version: Number($('#ngp-detail').dataset.version),
          action: 'edit',
        };
      } else if (f.id === 'completion-form') {
        path = '/api/tasks/update';
        payload = {
          ...v,
          id: r.id,
          version: Number($('#ngp-detail').dataset.version),
          action: r.phase === 'Concluído' ? 'reopen' : 'complete',
          // Clicking Confirmar baixa is the user's confirmation of completion.
          // Keep the existing API contract; this is not evidence of filing.
          ...(r.phase === 'Concluído' ? {} : {
            evidence: 'Cumprimento confirmado pelo usuário na baixa do Legal Hub.',
            filing_confirmed: false,
          }),
        };
      } else if (f.id === 'new-task-form') {
        path = '/api/tasks/create';
        payload = {
          ...v,
          publication_id: selected,
          publication_version: Number($('#ngp-detail').dataset.pubVersion),
          confirmed_group: v.confirmed_group === 'on',
        };
      } else if (f.id === 'distribution-form') {
        path = '/api/distributions';
        payload = { ...v, confirmed: v.confirmed === 'on' };
      } else if (f.id === 'link-form') {
        path = '/api/publications/link';
        payload = {
          ...v,
          publication_id: selected,
          publication_version: Number($('#ngp-detail').dataset.pubVersion),
          confirmed_group: v.confirmed_group === 'on',
        };
      } else return;
      payload.request_id = f.dataset.requestId || crypto.randomUUID();
      f.dataset.requestId = payload.request_id;
      busy = true;
      const button = f.querySelector('button');
      button.disabled = true;
      try {
        const result = await api(path, payload);
        editing = false;
        selected = null;
        if (f.id === 'manual-task-form') {
          $('#ngp-week').value = v.due === actualToday() ? 'hoje' : 'dia';
          $('#ngp-day').value = v.due;
          $('#ngp-lawyer').value = [v.lawyer,...v.co_lawyers].includes(data.user.id) ? 'meu' : v.lawyer;
          $('#ngp-search').value = '';
          page = 0;
          selected = result.id;
        }
        if (f.id === 'distribution-form') view = 'iniciais';
        say(
          result.sync === 'pending'
            ? 'Salvo. Aguardando confirmação do Claudinho.'
            : payload.action === 'complete'
              ? 'Baixa registrada no Legal Hub e incluída no histórico.'
              : 'Registro salvo e incluído no histórico.',
        );
        await refresh();
        if (modalPublicacao?.open) modalPublicacao.close();
      } catch (e) {
        say(e.message, true);
        let aviso=f.querySelector('[role=alert]');
        if (!aviso) { aviso=document.createElement('p'); aviso.setAttribute('role','alert'); aviso.className='error'; f.insertBefore(aviso,button); }
        aviso.textContent=e.message;
        if (e.status === 400 || e.status === 409) delete f.dataset.requestId;
        button.disabled = false;
      } finally {
        busy = false;
      }
    }, {signal:listeners.signal});
    $('#ngp-search').addEventListener('input', () => {
      page = 0;
      render();
    });
    // Ordenação é só apresentação: volta à primeira página e mantém filtros, seleção e dados.
    $('#ngp-order').addEventListener('change', () => {
      page = 0;
      render();
    });
    $('#ngp-week').value = 'hoje';
    $('#ngp-day').value = today;
    function changePeriod() {
      page = 0;
      selected = null;
      editing = false;
      render();
    }
    $('#ngp-week').addEventListener('change', changePeriod);
    $('#ngp-day').addEventListener('change', changePeriod);
    $('#ngp-lawyer').innerHTML =
      '<option value="meu">Meus prazos</option><option value="">Todos os responsáveis</option><option value="lourenco">Lourenço</option><option value="lucca">Lucca</option><option value="jeronimo">Jerônimo</option><option value="nao-informado">Responsável não informado</option>';
    $('#ngp-lawyer').value = 'meu';
    $('#ngp-lawyer').addEventListener('change', () => {
      page = 0;
      selected = null;
      editing = false;
      render();
    });

    abrirNovoPrazo = pasta => {
      if (!integrado) {
        abrirModalNovoPrazo(null);
        if (pasta) {
          const seletor = document.getElementById('prazoPastaSelect');
          seletor.value = pasta.id;
          seletor.dispatchEvent(new Event('change'));
        }
      } else if (!data) say('Aguarde a conexão com o controle de prazos.', true);
      else if (pasta && !['ativa','ativo'].includes(String(pasta.status).trim().toLowerCase())) {
        say('A pasta precisa estar ativa para receber um novo prazo.', true);
      } else manualTaskForm(pasta);
    };
    refreshNative = () => { if (!disposed && !editing) render(); };
    const filtrosLista = ['#ngp-week','#ngp-day','#ngp-lawyer','#ngp-search','#ngp-order'];
    posicao = () => ({view,page,filtros:filtrosLista.map(id=>$(id).value)});
    restaurarPosicao = p => {
      if (disposed || p.view === 'intimacoes') return;
      filtrosLista.forEach((id,i)=>{ $(id).value = p.filtros[i]; });
      view = p.view;
      page = p.page;
      selected = null;
      editing = reviewOnly = mostrarArquivadas = false;
      render();
    };
    showPeriod = (period, todos) => {
      view = 'prazos';
      selected = null;
      page = 0;
      editing = false;
      reviewOnly = false;
      $('#ngp-week').value = period;
      $('#ngp-lawyer').value = todos ? '' : 'meu';
      $('#ngp-search').value = '';
      render();
    };
    openTask = (id) => {
      view = 'prazos';
      selected = id;
      page = 0;
      editing = false;
      const r = data && consultaTasks(data, true).find(t => t.id === id);
      $('#ngp-week').value = !r?.due ? 'all' : r.due === actualToday() ? 'hoje' : 'dia';
      if (r?.due) $('#ngp-day').value = r.due;
      $('#ngp-lawyer').value = correspondeResponsavelPrazo(r || {}, 'meu', data.user.id) ? 'meu' : (r?.lawyer || 'nao-informado');
      $('#ngp-search').value = '';
      if (r?.phase === 'Concluído') view = 'concluidos';
      if (r?.phase === 'Cancelado') view = 'cancelados';
      render();
    };
    if (!integrado) {
      data = {local:true, tasks:[], publications:[], distributions:[], meta:{}, lawyers:{},
        user:{id:state.meuPerfil?.nome || ''}};
      dashboardData = data;
      const select = $('#ngp-lawyer');
      function atualizarLocal() {
        const filtro = select.value;
        const nomes = [...new Set([...(state.usuarios || []).map(u=>u.nome),
          ...(state.prazos || []).flatMap(p=>(p.responsavel || '').split(/[;,]/))].map(n=>(n || '').trim()).filter(Boolean))].sort();
        select.innerHTML = '<option value="meu">Meus prazos</option><option value="">Todos os responsáveis</option>' +
          nomes.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
        select.value = nomes.includes(filtro) || filtro === '' ? filtro : 'meu';
        data.user.id = state.meuPerfil?.nome || '';
        render();
      }
      for (const selector of ['#sync-status','#backup-health','#sync-now','#add-distribution','[data-view=iniciais]','#ngp-note','#ngp-distributed'])
        $(selector).hidden = true;
      refreshNative = () => { if (!disposed && !editing) atualizarLocal(); };
      atualizarLocal();
      return () => { disposed = true; listeners.abort(); };
    }
    atualizarDistribuicoes = refresh;
    refresh();
    const timer = setInterval(() => {
      if (
        document.visibilityState === 'visible' &&
        (root.getClientRects().length || document.getElementById('subtab-intimacoes')?.getClientRects().length || document.getElementById('view-pastas')?.classList.contains('is-active') ||
          document
            .getElementById('view-painel')
            ?.classList.contains('is-active')) &&
        !busy && !leiturasEmCurso && !modalPublicacao?.open &&
        // A caixa não precisa baixar o histórico da VPS a cada 15 segundos.
        (root.getClientRects().length || !document.getElementById('subtab-intimacoes')?.getClientRects().length ||
          !!erroIntimacoes || Date.now() - ultimaLeitura >= 60000) &&
        !editing
      )
        refresh();
    }, 15000);
    return () => {
      disposed = true;
      listeners.abort();
      clearInterval(timer);
      if (posicaoDoPainel) { modalPublicacao.close(); devolverPainel(); }
      root.replaceChildren();
    };
  }
})();
