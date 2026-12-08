import tempfile, unittest, uuid
from pathlib import Path
from store import Store, Conflict
from legalhub import LegalHub
from confirmar_autoria_legada import confirmar

class Cadastro(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Store(Path(temp.name)/'teste.db')
    def test_cadastro_e_repeticao(self):
        form = dict(title='Peticionar',lawyer='lucca',client='Cliente Teste',due='2026-12-15',
                    folder_id='pasta-1',request_id=uuid.uuid4().hex)
        result = self.store.manual_task(form,'lucca')
        self.assertEqual(result,self.store.manual_task(form,'lucca'))
        with self.assertRaises(Conflict):
            self.store.manual_task(dict(form,request_id=uuid.uuid4().hex),'lucca')
        self.store.manual_task(dict(form,client='Outra pessoa',folder_id='pasta-2',reason='Observação',
                                    request_id=uuid.uuid4().hex),'lucca')
        rows = self.store.snapshot()['tasks']
        self.assertEqual({(t['folder_id'],t['observations']) for t in rows},{('pasta-1',''),('pasta-2','Observação')})
        self.assertTrue(all(t['sync_target']=='legalhub' for t in rows))
        with self.store.db() as c:
            self.assertEqual(c.execute('select count(*) from outbox').fetchone()[0],0)
    def test_pasta_acessivel(self):
        hub=LegalHub({'legalhub':{'empresa_id':'office'}})
        def call(path,token):
            self.assertIn('empresa_id=eq.office',path)
            self.assertEqual(token,'teste')
            return [{'cliente':'Cliente correto','status':'ativo','id':'abc'}]
        hub.call=call
        form={'folder_id':'abc','client':'Outro'}
        hub.check_folder(form,'teste')
        self.assertEqual(form['client'],'Cliente correto')
        hub.call=lambda *_: []
        with self.assertRaises(ValueError): hub.check_folder(form,'teste')
    def test_atribuicao_pontual(self):
        with self.store.db() as c:
            c.execute("insert into tasks(id,title,due,phase,updated) values('feito','Teste','2026-12-02','Concluído','2026-12-03')")
        self.assertEqual(confirmar(self.store),1)
        self.assertEqual(confirmar(self.store,True),1)
        self.assertEqual(confirmar(self.store,True),0)
        self.assertEqual(self.store.snapshot()['tasks'][0]['completed_by'],'lourenco')
        with self.store.db() as c:
            self.store.audit(c,'task','feito','lucca','reopen',{'phase':'Concluído'},{'phase':'Pendente'},'reabriu')
            self.store.audit(c,'task','feito','lucca','complete',{'phase':'Pendente'},{'phase':'Concluído'},'concluiu')
        self.assertEqual(self.store.snapshot()['tasks'][0]['completed_by'],'lucca')
