"""Fixed private Outlook reconciliation endpoint; no access to agents or DB."""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path


def run(check=False):
    config = json.loads(Path('/etc/ng-legalhub-outlook/config.json').read_text())
    request = urllib.request.Request(
        'https://gcucadlnxttlxckravui.supabase.co/functions/v1/agenda-outlook-pull',
        data=json.dumps({'mode': 'check' if check else 'run'}).encode(),
        headers={'Content-Type': 'application/json', 'x-legalhub-outlook-key': config['key']},
        method='POST',
    )
    try:
        with urllib.request.urlopen(request, timeout=140) as response:
            result = json.load(response)
    except urllib.error.HTTPError as error:
        print(json.dumps({'ok': False, 'http_status': error.code}))
        return 1
    except (OSError, ValueError):
        print(json.dumps({'ok': False, 'error': 'connection_unconfirmed'}))
        return 1
    # Log operational counters only, never event content, IDs or credentials.
    safe = {k: result.get(k) for k in ('mode', 'skipped_outside_window', 'connections', 'calendar_checks', 'checked', 'updated', 'deleted', 'restored', 'pending', 'conflict', 'unchanged', 'skipped', 'errors')}
    print(json.dumps(safe))
    return 1 if result.get('errors') else 0


if __name__ == '__main__':
    raise SystemExit(run(check='--check' in sys.argv))
