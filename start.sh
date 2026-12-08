#!/bin/sh
set -eu
cd "$(dirname "$0")"
[ -x .venv/bin/python ] || python3 -m venv .venv
requirements=requirements-proxy.txt
imports='import yaml, ruamel.yaml, mitmproxy'
if [ "${1-}" = '--offline' ]; then
  requirements=requirements.txt
  imports='import yaml, ruamel.yaml'
  shift
fi
if ! .venv/bin/python -c "$imports" >/dev/null 2>&1; then
  .venv/bin/python -m pip install -r "$requirements"
fi
exec .venv/bin/python server.py "$@"
