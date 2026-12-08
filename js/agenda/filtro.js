// Agenda pessoal e cartão semanal usam a mesma identidade para cada evento.
function eventoDaMinhaAgenda(evento) {
  const normalizar = valor => String(valor || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const perfil = normalizar(state.meuPerfil?.nome);
  if (!perfil) return false;
  const aceitaAbreviacao = state.user?.email?.toLowerCase() === 'lourenco@ngadvogados.com.br';
  return [evento?.responsavel, evento?.participantes].some(campo =>
    String(campo || '').split(/[;,]/).some(parte => {
      const nome = normalizar(parte);
      return nome === perfil || (aceitaAbreviacao && nome === 'lourenco grieco');
    })
  );
}
