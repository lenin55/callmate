#!/usr/bin/env bash
# Sends https://<your domain>/webhooks/bolna/* to the API, so Bolna can ask about incoming
# calls. Without it nginx answers with the admin page.
# Only Bolna. To use Twilio, add the same rule for /webhooks/twilio/ (the API checks Twilio's signature).
# Run on the server: sudo CALLMATE_DOMAIN=callmate.example.com bash scripts/server/nginx-webhooks.sh [nginx site file]
# Safe to run twice. A config nginx rejects is put back as it was.
set -euo pipefail
domain="${CALLMATE_DOMAIN:?Set CALLMATE_DOMAIN to your domain}"
conf=$(readlink -f "${1:-/etc/nginx/sites-enabled/callmate}")
backup="${BACKUP_DIR:-/var/backups}/nginx-callmate.$(date +%Y%m%d%H%M%S)"
cp -p "$conf" "$backup"

python3 - "$conf" <<'PY'
import re, sys
path = sys.argv[1]
text = open(path).read()
# HTTPS only: these requests carry the caller's number, so they are not logged either.
rule = '''
    # Callmate: incoming calls from Bolna
    location ^~ /webhooks/bolna/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        access_log off;
    }
'''
def block_end(start):
    depth = 0
    for i in range(start, len(text)):
        depth += {'{': 1, '}': -1}.get(text[i], 0)
        if depth == 0:
            return i
    sys.exit('Unbalanced braces in ' + path)
for m in re.finditer(r'^[ \t]*server\s*\{', text, re.M):
    block = text[m.start():block_end(m.end() - 1)]
    if not re.search(r'^\s*listen[^;]*\b443\b', block, re.M):
        continue
    if '/webhooks/bolna/' in block:
        print('Already there, nothing to change.')
        sys.exit(0)
    open(path, 'w').write(text[:m.end()] + rule + text[m.end():])
    print('Rule added.')
    sys.exit(0)
sys.exit('No HTTPS server found in ' + path + '. Nothing was changed.')
PY

if ! nginx -t; then
  cp -p "$backup" "$conf"
  echo "nginx rejected it. Put back $conf; nothing changed." >&2
  exit 1
fi
systemctl reload nginx
echo "Done. Old config: $backup"
sleep 1
echo -n 'Check (should say json, not html): '
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "https://$domain/webhooks/bolna/inbound"
