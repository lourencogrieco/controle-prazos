"""Atribuição pontual das baixas históricas confirmadas pelo titular em 08/12/2026."""
import argparse
from store import Store

MARKER = 'autoria_confirmada_20261208'

def confirmar(store, aplicar=False):
    with store.db() as db:
        db.execute('BEGIN IMMEDIATE')
        if db.execute('SELECT 1 FROM meta WHERE key=?', (MARKER,)).fetchone():
            return 0
        elegiveis = [t for t in store.snapshot()['tasks']
                     if t['phase'] == 'Concluído' and not t.get('completed_by')]
        if aplicar:
            for task in elegiveis:
                store.audit(db, 'task', task['id'], 'lourenco', 'confirm_historical_author',
                            {'completed_by': None}, {'completed_by': 'lourenco',
                            'completed_at': task.get('completed_at') or ''},
                            'Autoria histórica confirmada por Lourenço em 08/12/2026')
            db.execute('INSERT INTO meta(key,value) VALUES(?,?)', (MARKER,str(len(elegiveis))))
        return len(elegiveis)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('database')
    parser.add_argument('--aplicar',action='store_true')
    args = parser.parse_args()
    print(confirmar(Store(args.database), args.aplicar))
