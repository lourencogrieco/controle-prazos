import json,tempfile,unittest
from pathlib import Path
import store
class HealthTests(unittest.TestCase):
 def test_public_health_projection_contains_no_secrets_and_does_not_mutate_rows(self):
  with tempfile.TemporaryDirectory() as td:
   s=store.Store(Path(td)/'db');path=Path(td)/'health.json';original=store.BACKUP_HEALTH
   try:
    store.BACKUP_HEALTH=path;path.write_text(json.dumps({'status':'ok','last_success_utc':'2026-12-08T13:00:00Z','private':'must-not-leak'}))
    with s.db() as c:before=list(c.iterdump())
    data=s.snapshot();self.assertEqual(data['meta']['backup_status'],'ok');self.assertNotIn('must-not-leak',json.dumps(data))
    with s.db() as c:self.assertEqual(before,list(c.iterdump()))
    path.write_text('malformed');self.assertNotIn('backup_status',s.snapshot()['meta'])
   finally:store.BACKUP_HEALTH=original
