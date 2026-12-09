"""Projeção de leitura para reconhecer o mesmo ato recebido pelos dois canais."""
import json

def anexar_recibos(store, publicacoes):
    grupos = {p['id']: p for p in publicacoes}
    with store.db() as con:
        linhas = con.execute(
            "SELECT publication_id, external_key, raw_json FROM publication_receipts ORDER BY external_key"
        )
        for linha in linhas:
            grupo = grupos.get(linha['publication_id'])
            if grupo is None:
                continue
            recibo = json.loads(linha['raw_json'])
            grupo.setdefault('recibos', []).append(str(recibo['id']))
            if 'documento' not in grupo:
                campos = ('siglaTribunal', 'tipoComunicacao', 'nomeOrgao', 'link',
                          'tipoDocumento', 'nomeClasse', 'status', 'meiocompleto', 'hash')
                grupo['documento'] = {c: recibo[c] for c in campos if recibo.get(c)}
            # Um ato coletado por um advogado pode nomear outros dois.
            for entrada in recibo.get('destinatarioadvogados') or []:
                advogado = entrada.get('advogado') or {}
                uf = str(advogado.get('uf_oab') or '').strip().upper()
                numero = ''.join(c for c in str(advogado.get('numero_oab') or '') if c.isdigit()).lstrip('0')
                if not numero or not uf:
                    continue
                oabs = grupo.setdefault('oabs_destinatarias', [])
                oab = uf + numero
                if oab in ('SP390928', 'SP487968', 'SP272305') and oab not in oabs:
                    oabs.append(oab)
