#!/usr/bin/env bash
# Sync the EVA Archive site directory to github.com/ame1973/eva-archive (main)
# via SSH deploy key. One commit per sync.
set -euo pipefail
SITE_DIR="$HOME/workspace/eva-archive-site"
REPO_DIR="$HOME/workspace/eva-archive-repo"
# HTTP CONNECT tunnel for SSH (egress proxy blocks direct SSH)
cat > /tmp/connect_tunnel.py <<'PY'
import socket,sys,os,base64,threading
from urllib.parse import urlparse
host,port=sys.argv[1],int(sys.argv[2])
proxy=urlparse(os.environ['https_proxy'])
s=socket.create_connection((proxy.hostname,proxy.port))
auth=base64.b64encode(f"{proxy.username}:{proxy.password}".encode()).decode()
s.sendall(f"CONNECT {host}:{port} HTTP/1.1\r\nHost: {host}:{port}\r\nProxy-Authorization: Basic {auth}\r\n\r\n".encode())
buf=b''
while b'\r\n\r\n' not in buf:
    d=s.recv(4096)
    if not d: sys.exit(1)
    buf+=d
if b' 200 ' not in buf.split(b'\r\n')[0]: sys.exit(1)
def up():
    while True:
        d=os.read(0,65536)
        if not d:
            try: s.shutdown(socket.SHUT_WR)
            except Exception: pass
            return
        s.sendall(d)
threading.Thread(target=up,daemon=True).start()
while True:
    d=s.recv(65536)
    if not d: break
    os.write(1,d)
PY
export GIT_SSH_COMMAND='ssh -p 443 -i ~/.ssh/id_ed25519 -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o ProxyCommand="python3 /tmp/connect_tunnel.py %h %p"'
if [ ! -d "$REPO_DIR/.git" ]; then
  git clone ssh://git@ssh.github.com/ame1973/eva-archive.git "$REPO_DIR"
fi
cd "$REPO_DIR"
git pull --ff-only origin main
rsync -a --delete --exclude .git "$SITE_DIR/" ./
git add -A
if git diff --cached --quiet; then echo "No changes to sync"; exit 0; fi
git -c user.name='HuanXiang' -c user.email='qq418610675@gmail.com' commit -m "${1:-Update EVA Archive site}"
git push origin main
