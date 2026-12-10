#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Proves a v0.7.7-beta app reads the new index shape as before.
# Usage: tests/old-app/run.sh [path/to/main-index/index.json]
# Needs the network: the sub-lists are fetched live, as the shipped app fetches them.
set -euo pipefail

app_root="$(cd "$(dirname "$0")/../.." && pwd)"
main_index="$(cd "$(dirname "${1:-$app_root/../main-index/index.json}")" && pwd)/$(basename "${1:-index.json}")"
old_app="$(mktemp -d)"
trap 'rm -rf "$old_app"' EXIT

git -C "$app_root" archive v0.7.7-beta | tar -x -C "$old_app"
ln -s "$app_root/node_modules" "$old_app/node_modules"
mkdir -p "$old_app/tests/old-app"
cp "$app_root/tests/old-app/catalog-unchanged.test.ts" "$old_app/tests/old-app/"
cat > "$old_app/vitest.old-app.config.mts" <<'CONFIG'
import base from './vitest.config'
export default { ...base, test: { ...base.test, include: ['tests/old-app/*.test.ts'] } }
CONFIG

cd "$old_app"
MAIN_INDEX="$main_index" NODE_OPTIONS=--no-experimental-webstorage npx vitest run --config vitest.old-app.config.mts
