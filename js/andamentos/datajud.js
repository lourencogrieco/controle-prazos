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
    const { data, error: reloadError } = await db
      .from('andamentos_processo')
      .select('*')
      .eq('pasta_id', pasta.id)
      .eq('empresa_id', state.empresaId)
      .order('data_hora', { ascending: false });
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
  const {data,error}=await db.from('datajud_sync_state').select('*').eq('pasta_id',pastaId).eq('empresa_id',state.empresaId).maybeSingle();
  if(error || !data || state.currentPastaId!==pastaId)return;
  const el=document.getElementById('cnjSyncInfo');
  if(el){
    const checked=new Date(data.checked_at).toLocaleString('pt-BR');
    const labels={partial:'Consulta parcial; cobertura pendente',success:'Consulta concluída',not_found:'Processo não localizado na base pública',error:'Consulta indisponível; registros preservados'};
    el.textContent=`CNJ/DataJud · ${labels[data.status] || data.status} · ${checked} · Coleta diária às 7h`;
    el.title=data.message || 'Fonte: Conselho Nacional de Justiça / DataJud. Prazos dependem da intimação oficial e da conferência do termo inicial.';
  }
}

