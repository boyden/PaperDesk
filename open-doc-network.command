#!/bin/zsh
set -e
cd -- "${0:A:h}"
python3 tools/docgraph/server.py start --open
