// Sincronização DataJud: consulta, persistência e estado da última coleta.
// A apresentação da pasta permanece em ../andamentos.js.

async function sincronizarAndamentos(silencioso = false) {
  const pasta = state.pastas.find(p => p.id === state.currentPastaId);
  if (!pasta) { if (!silencioso) toast('Abra uma pasta primeiro.', 'error'); return; }

  const processo = pasta.processo;
  if (!processo) {
    if (!silencioso) toast('Esta pasta não tem número de processo cadastrado. Edite a pasta e preencha o campo "Número do Processo".', 'error');
    return;
  }

  const btn = document.getElementById('btnSyncCNJ');
  if (btn) { btn.disabled = true; btn.textContent = silencioso ? 'Atualizando…' : 'Sincronizando…'; }

  try {
    const res  = await proxyFetch(`/api/cnj-proxy?numero=${encodeURIComponent(processo)}`);
    const json = await res.json();

    if (!res.ok) {
      // Never route an eproc case into an unrelated ESAJ lookup, or turn an
      // upstream failure into a successful empty synchronization.
      await db.rpc('datajud_sync_pasta', {p_pasta_id:pasta.id,p_payload:{numeroFormatado:processo,status:res.status===404?'not_found':'error',message:json.error || 'Consulta indisponível.'}});
      if (!silencioso) toast(json.error || 'Erro ao consultar DataJud.', 'error');
      await carregarStatusDatajud(pasta.id);
      return;
    }
    const movimentos = json.movimentos || [];
    const {data:receipt,error:saveError}=await db.rpc('datajud_sync_pasta', {p_pasta_id:pasta.id,p_payload:{...json,status:json.complete===false?'partial':'success',message:json.complete===false?'Consulta parcial do DataJud; somente andamentos confirmados foram salvos.':''}});
    if(saveError) {if(!silencioso) toast('Erro ao salvar andamentos: '+saveError.message,'error');return;}

    // Reload from DB to show updated data
    const { data, error: reloadError } = await consultarMovimentosDaPasta(state.empresaId, pasta.id);
    if (state.currentPastaId !== pasta.id) return;
    if (reloadError) {
      if (!silencioso) toast('Andamentos salvos, mas não foi possível recarregar a lista. Atualize a pasta para conferir.', 'error');
      return;
    }
    state.andamentosCNJ = montarAndamentosComIntimacoesVinculadas(data || [], pasta.id);
    renderAndamentosNasInstancias(state.andamentosCNJ);
    await carregarStatusDatajud(pasta.id);

    if (!silencioso) {
      toast(`${receipt.inserted} novo(s) andamento(s) salvo(s); ${movimentos.length - receipt.inserted} já registrado(s).${json.complete===false?' Consulta parcial; cobertura pendente.':''}`);
    }
  } catch (e) {
    console.error('Erro sincronizar CNJ:', e);
    if (!silencioso) toast('Erro: ' + e.message, 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '↻ Sincronizar CNJ'; }
  }
}


async function carregarStatusDatajud(pastaId) {
  const empresaId=state.empresaId;
  const {data,error}=await db.from('datajud_sync_state').select('*').eq('pasta_id',pastaId).eq('empresa_id',state.empresaId).maybeSingle();
  if(error || !data || state.currentPastaId!==pastaId || state.empresaId!==empresaId)return;
  const el=document.getElementById('cnjSyncInfo');
  if(el){
    const checked=new Date(data.checked_at).toLocaleString('pt-BR');
    const labels={partial:'Consulta parcial; cobertura pendente',success:'Consulta ao CNJ',not_found:'Processo não localizado na base pública',error:'Consulta indisponível; registros preservados'};
    el.textContent=`${labels[data.status] || data.status} · ${checked} · Coleta às 7h`;
    el.title='A consulta ao DataJud não acessa o eproc. '+(data.message || 'Fonte: Conselho Nacional de Justiça / DataJud. Prazos dependem da intimação oficial e da conferência do termo inicial.');
  }
}


// Consulta direta independente do botão CNJ. A fila valida a empresa, o CNJ e o grau.
let painelEproc;
function prepararEproc(pastaId) {
  clearTimeout(painelEproc?.timer);
  const btn = document.getElementById('btnSyncEproc');
  const info = document.getElementById('eprocSyncInfo');
  painelEproc = null;
  if (!btn || !info) return;
  btn.hidden = true;
  btn.style.display = 'none';
  info.textContent = '';
  info.hidden = true;
  const pasta = state.pastas.find(p=>p.id===pastaId);
  if (!pasta || pasta.status === 'arquivado' || typeof db.rpc !== 'function') return;
  const numeros = [pasta.processo,...(pasta.processosVinculados||[]).map(v=>v.numero)];
  if (!numeros.some(n=>/^\d{13}826\d{4}$/.test(String(n||'').replace(/\D/g,'')))) return;
  painelEproc = {pastaId,empresa:state.empresaId,btn,info,esperando:false};
  conferirEproc(painelEproc,false);
}

function solicitarEproc() {
  if (painelEproc && !painelEproc.btn.disabled) return conferirEproc(painelEproc,true);
}

async function conferirEproc(ctx,pedir) {
  const {btn,info,pastaId,empresa} = ctx;
  const atual = () => painelEproc===ctx && pastaId===state.currentPastaId && empresa===state.empresaId;
  if (!atual() || ctx.ocupado) return;
  ctx.ocupado = true;
  btn.disabled = true;
  clearTimeout(ctx.timer);
  try {
    const {data,error} = await db.rpc('eproc_solicitacao',{p_pasta:pastaId,p_pedir:pedir});
    if (!atual()) return;
    if (error || !data) throw Error('fila');
    btn.hidden = !data.total;
    btn.style.display = data.total ? '' : 'none';
    info.hidden = false;
    if (!data.total) {
      info.textContent = 'eproc · Confira o número e o vínculo desta pasta antes de sincronizar.';
      return;
    }
    btn.disabled = !!data.pendentes;
    btn.textContent = data.pendentes ? 'Aguardando eproc…' : '↻ Sincronizar eproc';
    if (data.pendentes) {
      ctx.esperando = true;
      info.textContent = 'Consulta solicitada ao eproc. A lista será atualizada ao terminar.';
      ctx.timer = setTimeout(()=>conferirEproc(ctx,false),10000);
      return;
    }
    const hora = data.ultimo ? new Date(data.ultimo).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}) : '';
    const motivo = {acesso:'Sessão do tribunal indisponível.',ocupado:'Navegador em uso.',limite:'Consultas temporariamente suspensas.',
      parcial:'Consulta parcial.',revisar:'Resultado para conferência.',restrito:'Consulta restrita.',invalido:'Número inválido.'};
    const alerta = data.falhas ? (motivo[data.estado] || 'Não foi possível concluir a consulta.') :
      data.ultimo && data.ok<data.total ? 'Cobertura parcial.' : '';
    info.textContent = ['eproc TJSP',hora ? 'Última verificação em '+hora : 'Coleta diária às 6h',alerta].filter(Boolean).join(' · ');
    if (ctx.esperando || pedir) {
      ctx.esperando = false;
      const res = await consultarMovimentosDaPasta(empresa,pastaId);
      if (!atual()) return;
      if (res.error || !Array.isArray(res.data)) {
        info.textContent += ' Atualize a pasta para conferir os andamentos.';
        return;
      }
      state.andamentosCNJ = montarAndamentosComIntimacoesVinculadas(res.data,pastaId);
      renderAndamentosNasInstancias(state.andamentosCNJ);
    }
  } catch {
    if (!atual()) return;
    info.hidden = false;
    info.textContent = 'Não foi possível confirmar a consulta do eproc. O histórico foi preservado.';
    btn.disabled = false;
    btn.textContent = '↻ Sincronizar eproc';
    btn.style.display = '';
    btn.hidden = false;
  } finally { ctx.ocupado = false; }
}
