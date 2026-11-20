#!/bin/zsh
set -e
cd -- "${0:A:h}"
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
if [[ ! -f dist/index.html ]]; then
  npm ci
  npm run build
fi
npm ci --prefix mcp
print 'PaperDesk 已安装。双击 start-paperdesk.command 开始使用。'
