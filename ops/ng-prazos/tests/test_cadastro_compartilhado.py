import tempfile
import unittest
import uuid
from pathlib import Path
from legalhub import LegalHub
from store import Conflict, Store


class CadastroCompartilhado(unittest.TestCase):
    def setUp(self):
        pasta = tempfile.TemporaryDirectory()
        self.addCleanup(pasta.cleanup)
        self.store = Store(Path(pasta.name) / 'teste.sqlite')
        self.form = dict(title='Providência de teste', due='2026-12-14', final_due='2026-12-16',
                         lawyer='jeronimo', co_lawyers=['lucca'], request_id=uuid.uuid4().hex)

    def test_pad_e_dois_responsaveis_uma_baixa(self):
        hub = LegalHub({'legalhub': {'empresa_id': 'escritorio'}})
        hub.call = lambda *_: [dict(id='p', cliente='Cliente de teste', status='ativo',
                                     numero_processo='PAD SEI 001/2026-A')]
        self.form['folder_id'] = 'p'
        hub.check_folder(self.form, 'fixture')
        resultado = self.store.manual_task(self.form, 'lucca')
        self.assertEqual(resultado, self.store.manual_task(self.form, 'lucca'))
        prazo, = self.store.snapshot()['tasks']
        self.assertEqual((prazo['folder_id'], prazo['cnj']), ('p', 'PAD SEI 001/2026-A'))
        self.assertEqual(prazo['responsibleIds'], ['jeronimo', 'lucca'])
        alteracao = dict(id=prazo['id'], version=1, due='2026-12-15', reason='Teste de edição',
                         request_id=uuid.uuid4().hex)
        self.assertTrue(hub.may_write(dict(legalhub=True, perfil='advogado', id='lucca'), alteracao, self.store))
        self.store.update(prazo['id'], alteracao, 'lucca')
        baixa = dict(version=2, action='complete', reason='Teste concluído', evidence='Fixture',
                     request_id=uuid.uuid4().hex)
        self.store.update(prazo['id'], baixa, 'lucca')
        with self.assertRaises(Conflict):
            self.store.update(prazo['id'], dict(baixa, request_id=uuid.uuid4().hex), 'jeronimo')
        salvo, = self.store.snapshot()['tasks']
        self.assertEqual((salvo['completed_by'], salvo['final_due']), ('lucca', '2026-12-16'))
        with self.store.db() as conn:
            self.assertEqual(conn.execute('SELECT COUNT(*) FROM outbox').fetchone()[0], 0)

    def test_pad_preservado_em_reagendamento_da_agenda_pessoal(self):
        form = dict(self.form, lawyer='lourenco', folder_id='p', cnj='PAD 123/2026-A')
        self.store.manual_task(form, 'lourenco')
        prazo, = self.store.snapshot()['tasks']
        evento = dict(id='A1', titulo=prazo['title'], tipo='Prazo', data=prazo['due'], hora='', status='pendente')
        self.store.import_agenda([evento])
        self.store.import_agenda([dict(evento, data='2026-12-15')])
        salvo, = self.store.snapshot()['tasks']
        self.assertEqual((salvo['cnj'], salvo['due'], salvo['responsibleIds']),
                         (form['cnj'], '2026-12-15', ['lourenco','lucca']))

    def test_invalido_sem_pasta_ou_corresponsavel_desconhecido(self):
        for campos in [dict(cnj='PAD 123/2026'), dict(co_lawyers=['outro'])]:
            with self.assertRaises(ValueError):
                self.store.manual_task(dict(self.form, **campos), 'lucca')
        self.assertEqual(self.store.snapshot()['tasks'], [])
