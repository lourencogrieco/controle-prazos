"""Run against the installed version of the service code and a temporary database."""
import concurrent.futures
import tempfile
import unittest
import uuid
from pathlib import Path

from store import Conflict, Store
from folder_distributions import reconcile


class Confirmacoes(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.store = Store(Path(directory.name) / 'teste.sqlite')
        self.r = dict(cnj='0000001-00.2020.8.26.0000', client='Parte fictícia', lawyer='lucca',
                      filed_on='2020-01-15', evidence='Recibo fictício', created='2020-01-16T14:00:00Z', actor='Outro usuário')
        self.folder = dict(id='pasta-sintetica', numero='10/2020-1', distribuicao_inicial=self.r)

    def test_salvamentos_concorrentes_contam_uma_vez_para_quem_protocolou(self):
        with concurrent.futures.ThreadPoolExecutor(4) as executor:
            results = list(executor.map(lambda _: reconcile(self.store, [self.folder]), range(4)))
        self.assertEqual(results, [[], [], [], []])
        row, = self.store.snapshot()['distributions']
        self.assertEqual((row['folder_id'], row['lawyer'], row['filed_on'], row['actor']),
                         ('pasta-sintetica', 'lucca', '2020-01-15', 'Outro usuário'))
        with self.store.db() as db:
            self.assertEqual(db.execute("select count(*) from audit where entity='distribution'").fetchone()[0], 1)
        with self.assertRaises(Conflict):
            self.manual()

    def manual(self):
        self.store.distribution(dict(self.r, confirmed=True, request_id=uuid.uuid4().hex), 'jeronimo')

    def test_manual_anterior_mantem_id_autoria_e_comprovante(self):
        self.manual()
        before, = self.store.snapshot()['distributions']
        self.assertEqual(reconcile(self.store, [self.folder]), [])
        after, = self.store.snapshot()['distributions']
        self.assertEqual(after, dict(before, folder_id=self.folder['id']))

    def test_divergencia_preserva_primeiro_lancamento(self):
        self.manual()
        before = self.store.snapshot()['distributions']
        other = dict(self.folder, distribuicao_inicial=dict(self.r, lawyer='jeronimo'))
        self.assertEqual(reconcile(self.store, [other]), [self.folder['numero']])
        self.assertEqual(self.store.snapshot()['distributions'], before)
