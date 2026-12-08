import json
import queue
import tempfile
import threading
import unittest
import uuid
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from server import serve
from store import Store


class DatasLucca(unittest.TestCase):
    def test_cadastro_edicao_baixa_e_limites_por_http(self):
        with tempfile.TemporaryDirectory() as pasta:
            store = Store(Path(pasta) / 'fixture.sqlite')
            servers = queue.Queue()

            def factory(address, handler):
                server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
                servers.put(server)
                return server

            config = {'host': 'teste.invalid', 'legalhub': {
                'enabled': True, 'empresa_id': 'teste', 'user_map': {'actor': 'lucca'}}}

            def identity(path, token):
                if path == '/auth/v1/user':
                    return {'id': 'actor'}
                return [{'user_id': 'actor', 'perfil': 'advogado', 'nome': 'Lucca Blois', 'empresa_id': 'teste'}]

            with patch('server.ThreadingHTTPServer', side_effect=factory), patch('server.LegalHub.call', side_effect=identity):
                worker = threading.Thread(target=serve, args=(config, store, 0, False), daemon=True)
                worker.start()
                server = servers.get(timeout=3)
                self.addCleanup(worker.join, 3)
                self.addCleanup(server.shutdown)

                def post(path, **body):
                    conn = HTTPConnection('127.0.0.1', server.server_port, timeout=4)
                    try:
                        body.setdefault('request_id', uuid.uuid4().hex)
                        conn.request('POST', '/api/legalhub/tasks/' + path, json.dumps(body),
                                     {'Authorization': 'Bearer ' + 'fixture-' * 5, 'Content-Type': 'application/json'})
                        response = conn.getresponse()
                        return response.status, json.loads(response.read())
                    finally:
                        conn.close()

                for who in ['lucca', 'jeronimo']:
                    self.assertEqual(post('manual', title='Teste ' + who, lawyer=who,
                                          due='2026-12-15', final_due='2026-12-22')[0], 200)
                own, other = sorted(store.snapshot()['tasks'], key=lambda r: r['lawyer'], reverse=True)
                for field in ['due', 'final_due']:
                    for extra in [{}, {'lawyer':'lucca'}]:
                        status, _ = post('update', id=other['id'], version=other['version'],
                                         reason='Teste das permissões', **{field: '2026-12-17'}, **extra)
                        self.assertEqual(status, 403)
                version = own['version']
                for field, date in [('due','2026-12-16'),('final_due','2026-12-23')]:
                    status, reply = post('update', id=own['id'], version=version,
                                         reason='Reagendamento de teste', **{field: date})
                    self.assertEqual((status,reply['sync']), (200,'synced'))
                    version += 1
                saved = next(t for t in store.snapshot()['tasks'] if t['id'] == own['id'])
                self.assertEqual((saved['due'], saved['final_due']),('2026-12-16','2026-12-23'))
                self.assertEqual(post('update', id=own['id'], due='2026-12-12', version=own['version'],
                                      reason='Edição antiga')[0], 409)
                close = dict(action='complete', id=own['id'], version=version, reason='Teste concluído',
                             evidence='Confirmação de teste', request_id=uuid.uuid4().hex)
                for _ in range(2):
                    self.assertEqual(post('update', **close)[0],200)
                saved = next(t for t in store.snapshot()['tasks'] if t['id'] == own['id'])
                self.assertEqual((saved['phase'], saved['completed_by']), ('Concluído','lucca'))
                self.assertEqual(sum(h['action']=='complete' for h in store.history(own['id'])),1)
                with store.db() as db:
                    self.assertEqual(db.execute('select count(*) from outbox').fetchone()[0],0)
