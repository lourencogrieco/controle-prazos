const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup() {
  const names = [...fs.readFileSync('index.html', 'utf8').matchAll(/class="nav-tab[^"\n]*"\s+data-view="([^"]+)"/g)].map(m => m[1]);
  function node(dataset = {}) {
    const classes = new Set();
    return { dataset, value: '', listeners: {}, classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) }, addEventListener(event, cb) { this.listeners[event] = cb; } };
  }
  const buttons = names.map(view => node({view}));
  const views = new Map([...names, 'configuracoes'].map(n => [`view-${n}`, node()]));
  const subtabs = ['prazos', 'tarefas', 'intimacoes'].map(subtab => node({subtab}));
  const panels = new Map(subtabs.map(t => [`subtab-${t.dataset.subtab}`, node()]));
  const filters = new Map(['filtroIntimacoesDe', 'filtroIntimacoesAte'].map(id => [id, node()]));
  const calls = [];
  const document = {
    querySelectorAll(selector) {
      if (selector.startsWith('.nav-tab')) return buttons;
      if (selector.startsWith('.view')) return [...views.values()];
      if (selector.startsWith('.subtab-panel')) return [...panels.values()];
      if (selector.startsWith('.subtab')) return subtabs;
      return [];
    },
    querySelector(selector) { return buttons.find(n => selector.includes(`data-view="${n.dataset.view}"`)) || null; },
    getElementById(id) { return views.get(id) || panels.get(id) || filters.get(id) || null; },
  };
  const ctx = {window:{},podeAcessar:()=>true,document, setInterval(){}, currentTime:()=> '10:00', Date};
  for (const fn of ['renderConfiguracoes','renderPipeline','renderAtividades','renderCalendario','initMobileKanbanNav','renderPrazosAba','renderTarefasAba','renderIntimacoesAba']) ctx[fn] = () => calls.push(fn);
  vm.createContext(ctx); vm.runInContext(fs.readFileSync('js/nav.js','utf8'), ctx);
  return {ctx, buttons, views, subtabs, panels, filters, calls};
}

test('todos os menus mantêm uma única tela ativa e executam a renderização correta uma vez', () => {
  const s = setup(); assert.equal(s.buttons.length, 7);
  for (const btn of s.buttons) {
    s.calls.length = 0; btn.listeners.click();
    assert.deepEqual(s.buttons.filter(b => b.classList.contains('active')), [btn]);
    assert.equal([...s.views.values()].filter(v => v.classList.contains('is-active')).length, 1);
    assert.equal(s.views.get('view-'+btn.dataset.view).classList.contains('is-active'), true);
    const expected = {agenda:['renderCalendario'], atividades:['renderAtividades','initMobileKanbanNav'], pipeline:['renderPipeline','initMobileKanbanNav']}[btn.dataset.view] || [];
    assert.deepEqual(s.calls, expected);
  }
  s.ctx.navegarPara('configuracoes'); assert.equal(s.calls.at(-1),'renderConfiguracoes');
});

test('abas de prazos, tarefas e intimações preservam renderizações, filtros e navegação móvel', () => {
  const s = setup();
  for (const tab of s.subtabs) {
    s.calls.length = 0; tab.listeners.click();
    assert.equal(s.subtabs.filter(t => t.classList.contains('is-active')).length, 1);
    assert.equal(s.panels.get('subtab-'+tab.dataset.subtab).classList.contains('hidden'), false);
    const expected = {prazos:['renderPrazosAba'], tarefas:['renderTarefasAba','initMobileKanbanNav'], intimacoes:['renderIntimacoesAba']}[tab.dataset.subtab];
    assert.deepEqual(s.calls, expected);
  }
  assert.match(s.filters.get('filtroIntimacoesDe').value, /^\d{4}-\d{2}-\d{2}$/);
});
