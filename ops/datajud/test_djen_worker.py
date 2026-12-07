import unittest
import djen_worker as d
class Tests(unittest.TestCase):
 def test_exact_oab_and_state(self):
  def item(number,uf):return {'destinatarioadvogados':[{'advogado':{'numero_oab':number,'uf_oab':uf}}]}
  self.assertTrue(d.belongs(item('0487968','SP'),'487968'))
  self.assertFalse(d.belongs(item('487968','RJ'),'487968'))
  self.assertFalse(d.belongs(item('272305','SP'),'487968'))
 def test_full_pagination_before_import(self):
  def get(params):return {'count':2,'items':[{'id':params['pagina'],'siglaTribunal':'TJSP','destinatarioadvogados':[{'advogado':{'numero_oab':'487968','uf_oab':'SP'}}]}]}
  self.assertEqual(len(d.collect('487968','2026-12-01','2026-12-07',get)),2)
  with self.assertRaisesRegex(ValueError,'truncada'):d.collect('487968','2026-12-01','2026-12-07',lambda p:{'count':1,'items':[]})
 def test_no_namesake_import(self):
  self.assertEqual(d.collect('487968','2026-12-01','2026-12-07',lambda p:{'count':1,'items':[{'id':1,'siglaTribunal':'TJSP','destinatarioadvogados':[]}]}),[])
if __name__=='__main__':unittest.main()
