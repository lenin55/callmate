#!/usr/bin/env bash
# Run pnpm while holding a workspace-wide lock, so parallel agents never run
# installs at the same time. Usage: scripts/pnpm-locked.sh --filter @callmate/api add foo
LOCK="$(cd "$(dirname "$0")/.." && pwd)/.pnpm-install.lock"
until mkdir "$LOCK" 2>/dev/null; do sleep 2; done
trap 'rmdir "$LOCK"' EXIT
pnpm "$@"
