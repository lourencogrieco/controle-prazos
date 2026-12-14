// A estrutura de Prazos usa os mesmos controles das demais abas de atividades.
function templatePrazosEscritorio() {
  return `
    <section class="ngp-content" aria-labelledby="ngp-title">
      <header class="ngp-heading">
        <div><h2 id="ngp-title">Prazos do escritório</h2><p id="period-label" class="small muted"></p></div>
        <span class="sys-tag" id="sync-status">Conectando…</span>
      </header>
      <div class="ngp-summary" role="group" aria-label="Listas de prazos no período">
        <button type="button" aria-pressed="true" data-view="prazos">Em aberto <strong id="ngp-open">—</strong></button>
        <button type="button" aria-pressed="false" data-view="concluidos">Concluídos <strong id="ngp-done">—</strong></button>
        <button type="button" aria-pressed="false" data-view="iniciais">Iniciais distribuídas <strong id="ngp-distributed">—</strong></button>
      </div>
      <div class="notice" id="backup-health" role="status"></div>
      <div id="ngp-archive-error" class="notice error" role="status" hidden>Não foi possível atualizar o arquivo pessoal de publicações.</div>
      <div id="feedback" class="notice" role="status" hidden></div>
      <div id="distribution-warning" class="notice" role="status" hidden></div>
      <div id="deadline-review" class="notice error" role="status" hidden></div>
      <div id="agenda-duplicates" class="notice" hidden></div>
      <div class="pane-toolbar ngp-toolbar">
        <label class="search-field">
          <svg class="search-ico" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <circle cx="6" cy="6" r="4.5" stroke="currentColor" stroke-width="1.5"/>
            <path d="M9.5 9.5l2.5 2.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <input id="ngp-search" type="search" aria-label="Buscar pasta, processo, parte ou providência" placeholder="Buscar pasta, processo, parte ou providência">
        </label>
        <label class="select-field"><select id="ngp-week" aria-label="Filtrar por período">
          <option value="hoje" selected>Hoje</option><option value="dia">Escolher dia</option>
          <option value="anteriores">Antes de hoje</option><option value="atual">Esta semana</option>
          <option value="proxima">Próxima semana</option><option value="">As duas semanas</option>
          <option value="all">Todo o histórico</option><option value="mes">Este mês</option>
          <option value="mes-anterior">Mês anterior</option>
        </select></label>
        <input id="ngp-day" class="input-sm" type="date" aria-label="Escolher dia dos prazos" hidden>
        <label class="select-field"><select id="ngp-lawyer" aria-label="Filtrar por responsável">
          <option value="meu" selected>Meus prazos</option><option value="">Todos os responsáveis</option>
          <option value="lourenco">Lourenço</option><option value="lucca">Lucca</option>
          <option value="jeronimo">Jerônimo</option><option value="nao-informado">Responsável não informado</option>
        </select></label>
        <label class="select-field" id="ngp-order-field"><select id="ngp-order" aria-label="Ordenar prazos">
          <option value="" selected>Ordem padrão (data interna)</option>
          <option value="vencimento-proximo">Vencimento mais próximo</option>
          <option value="vencimento-distante">Vencimento mais distante</option>
        </select></label>
        <div class="ngp-commands">
          <button type="button" class="btn-outline" data-view="cancelados" hidden>Consultar cancelados</button>
          <button class="btn-outline" id="export-tasks" disabled>Exportar CSV</button>
          <button class="btn-outline" id="sync-now">Atualizar prazos</button>
          <button class="btn-outline" id="add-distribution">Registrar distribuição</button>
          <button class="btn-primary" id="add-task">+ Novo prazo</button>
        </div>
      </div>
      <div id="ngp-workspace" class="workspace">
        <section class="panel list" aria-labelledby="ngp-list-title">
          <div class="list-head">
            <h3 id="ngp-list-title">Prazos em aberto</h3>
            <button type="button" class="btn-outline" id="ngp-archive-filter" hidden>Minhas arquivadas</button>
            <span id="ngp-count" class="small muted"></span>
          </div>
          <div id="ngp-rows"></div>
          <div class="pager" id="ngp-pager" hidden>
            <button class="btn-outline" data-page="prev">Anterior</button>
            <span id="ngp-page" class="small muted"></span>
            <button class="btn-outline" data-page="next">Próxima</button>
          </div>
        </section>
        <aside id="ngp-detail" class="panel detail" aria-label="Detalhes do lançamento" hidden></aside>
      </div>
      <section class="panel list" id="ngp-tarefas-intimacoes" hidden>
        <div class="list-head"><h3>Tarefas das intimações</h3></div><div id="ngp-tarefas-rows"></div>
      </section>
      <p class="small muted" id="ngp-note" hidden></p>
    </section>`;
}
