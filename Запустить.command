#!/bin/zsh
set -e
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(+process.versions.node.split(".")[0] < 22 ? 1 : 0)'; then
  for candidate in "$HOME"/.local/node-v*/bin/node(NOn) "$HOME"/.nvm/versions/node/v*/bin/node(NOn); do
    if "$candidate" -e 'process.exit(+process.versions.node.split(".")[0] < 22 ? 1 : 0)'; then
      export PATH="$(dirname "$candidate"):$PATH"
      break
    fi
  done
fi
if ! command -v node >/dev/null; then
  echo 'Для запуска установите Node.js 24 LTS и повторите запуск.'
  read -k 1
  exit 1
fi
if [[ ! -f backend/node_modules/express/package.json ]]; then
  npm ci --prefix backend --no-fund --no-audit
fi
if [[ ! -f dist/index.html ]]; then
  npm ci --no-fund --no-audit
  npm run build
fi
exec node backend/src/server.js --open
