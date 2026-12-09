"""Reconcilia confirmações persistidas nas pastas com o livro de distribuições."""
from urllib.parse import urlencode

PAGE_SIZE = 250


def confirmed_folders(hub, token):
    after = None
    while True:
        query = {'select': 'id,numero,distribuicao_inicial', 'empresa_id': 'eq.' + hub.config['empresa_id'],
                 'distribuicao_inicial': 'not.is.null', 'order': 'id.asc', 'limit': PAGE_SIZE}
        if after is not None:
            query['id'] = 'gt.' + after
        rows = hub.call('/rest/v1/pastas?' + urlencode(query), token)
        yield from rows
        if len(rows) < PAGE_SIZE:
            return
        after = rows[-1]['id']


def reconcile(store, folders):
    from store import uid

    conflicts = []
    # A leitura remota termina antes de obter o bloqueio de escrita local.
    folders = list(folders)
    if not folders:
        return conflicts
    with store.db() as db:
        db.execute('BEGIN IMMEDIATE')
        for folder in folders:
            r = folder['distribuicao_inicial']
            prior = db.execute('SELECT id,lawyer,filed_on,folder_id FROM distributions WHERE cnj=?',
                               (r['cnj'],)).fetchone()
            if prior:
                if (prior['lawyer'] != r['lawyer'] or prior['filed_on'] != r['filed_on']
                        or prior['folder_id'] not in (None, folder['id'])):
                    conflicts.append(folder['numero'])
                elif prior['folder_id'] is None:
                    db.execute('UPDATE distributions SET folder_id=? WHERE id=?', (folder['id'], prior['id']))
                    store.audit(db, 'distribution', prior['id'], r['actor'], 'link_folder', None,
                                {'folder_id': folder['id']}, 'Vinculada à pasta com o mesmo processo.')
                continue
            record_id = uid()
            db.execute('''INSERT INTO distributions(id,cnj,client,lawyer,filed_on,evidence,note,actor,created,folder_id)
                          VALUES(?,?,?,?,?,?,?,?,?,?)''',
                       (record_id, r['cnj'], r['client'], r['lawyer'], r['filed_on'], r['evidence'],
                        '', r['actor'], r['created'], folder['id']))
            store.audit(db, 'distribution', record_id, r['actor'], 'confirm', None,
                        dict(r, folder_id=folder['id']), 'Distribuição confirmada na pasta do Legal Hub.')
    return conflicts
