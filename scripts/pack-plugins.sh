#!/bin/sh
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Build .b3 plugin packages from plugins/<name>/ source directories.
#
# Usage:
#   ./scripts/pack-plugins.sh                     # build all plugins
#   ./scripts/pack-plugins.sh rfid-ntag           # build one plugin (compat only, see note below)
#   ./scripts/pack-plugins.sh camera-hw-accel remote-screen  # build several (compat only)
#
# Thin delegator (relay stage 2, re-pointed stage 4, bake gate retired stage 6): this script resolves
# the bundle list, prechecks bundled doc-video weight, then hands the actual packing (the .b3 archive +
# the bundled index) to scripts/app-bundle.mjs, the app's own offline-bundle build glue, which calls the
# b3-builder core as a library (skip-if-unchanged on) for each plugin dir. The class-aware refuse-to-pack
# bake gate (R2) is no longer here: app-bundle.mjs now bakes any not-yet-baked payload and runs
# b3-builder's assertBaked per plugin dir, so the "was it baked?" invariant lives in the one build core
# for every consumer, not in this shell. app-bundle.mjs always packs the FULL bundled + variant set in one
# pass, so a specific-name invocation is accepted for compatibility but no longer skips the others
# (previously a perf shortcut, never exercised by an automated caller: predev/prebuild and e2e.sh always
# call this with no args).
#
# Requires: jq, node, npm (to install the adapter client's toolchain its stage-package.sh bundles the
# client with), and the @bespok3d/builder dev dependency installed (npm install). A release
# (B3D_RELEASE=1) also needs git, network and python3 with venv: it lays out the commits
# pinned-sources.json names (scripts/pinned-workspace.mjs) instead of reading the sibling repos.
#
# SIGNING: app-bundle.mjs signs every packed .b3 and the index when REGISTRY_SIGNING_KEY holds an
# armored private key, and stamps that key's fingerprint as the publisher of every packed manifest and
# every catalog entry. Without the variable the build is UNSIGNED (packages install at trust tier
# 'unknown') and says so on the last line it prints. The key is never a flag and never read from a file
# here: it arrives through the environment of whoever runs the build.
#
#   export REGISTRY_SIGNING_KEY="$(gpg --export-secret-keys --armor <key-id>)"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_DIR="$(dirname "$SCRIPT_DIR")"
DIST_DIR="$REPO_DIR/dist/plugins"
BUNDLE_CONFIG="$SCRIPT_DIR/bundle.json"
B3_BUILDER_DIR="$REPO_DIR/node_modules/@bespok3d/builder"

PLUGIN_MAP=""

# The workspace the bundle is built from, laid out like the real one (plugins/, daemon/, adapters/,
# main-index/).
# A release builds from the commits pinned-sources.json names (pinned-workspace.mjs lays them out and
# stages the daemon and adapters), so a release ships the plugin commits the app's tests read and
# nothing has to be remembered to keep the two together. Any other build reads the sibling repos as
# they are, so a plugin being worked on packs without moving its pin.
workspace_dir() {
  if release_mode; then
    node "$SCRIPT_DIR/pinned-workspace.mjs"
  else
    (cd "$REPO_DIR/.." && pwd)
  fi
}

# Plugin sources live in the workspace's plugins/ tree (the repo split). Each plugin owns its version
# in its own repo. Identity is the manifest .name, so the directory layout (a solo repo's plugin/ vs a
# co-repo's <id>/) does not matter.
#
# The daemon and the adapters bundle like any other plugin (see bundle.json), but neither repo holds a
# package as it ships: the daemon root would package the whole repo, tests and all, and an adapter
# package is composed (the bundled client, a manifest merged with the client's metadata, the jinni
# trees). So discovery must be pointed at the STAGED output, never a repo dir.
set_workspace_paths() {
  PLUGINS_DIR="$WORKSPACE_DIR/plugins"
  DAEMON_DIR="$WORKSPACE_DIR/daemon"
  ADAPTERS_DIR="$WORKSPACE_DIR/adapters"
  DAEMON_PACKAGE_DIR="$DAEMON_DIR/dist/package"
  ADAPTERS_PACKAGE_DIR="$ADAPTERS_DIR/dist/package"
}

# An adapter is a top-level folder of the adapters repo carrying a manifest.json, the same rule
# pinned-workspace.mjs stages a release by. The repo's stage script stages only the folders it is named.
adapter_folders() {
  for manifest in "$ADAPTERS_DIR"/*/manifest.json; do
    [ -f "$manifest" ] || continue
    basename "$(dirname "$manifest")"
  done
}

# Each adapter's client is bundled with its own esbuild, so a fresh checkout installs it first, the
# way build_core installs b3-builder's.
install_adapter_toolchain() {
  adapter_dir="$1"
  [ -d "$adapter_dir/node_modules" ] && return 0
  echo "Installing the $(basename "$adapter_dir") client toolchain (npm ci)..."
  ( cd "$adapter_dir" && npm ci ) || { echo "ERROR: $(basename "$adapter_dir") npm ci failed." >&2; exit 1; }
}

stage_adapters() {
  folders=$(adapter_folders)
  [ -n "$folders" ] || return 0
  for folder in $folders; do
    install_adapter_toolchain "$ADAPTERS_DIR/$folder"
  done
  # shellcheck disable=SC2086 # one argument per adapter folder; a folder name holds no space
  sh "$ADAPTERS_DIR/scripts/stage-package.sh" $folders || { echo "ERROR: adapters stage-package.sh failed." >&2; exit 1; }
}

# A dev build stages the sibling repos with their own stage-package.sh (each skipped when the sibling
# repo is absent, e.g. a bare checkout). A release workspace arrives already staged.
stage_bundled_packages() {
  if [ -f "$DAEMON_DIR/scripts/stage-package.sh" ]; then
    sh "$DAEMON_DIR/scripts/stage-package.sh" || { echo "ERROR: daemon stage-package.sh failed." >&2; exit 1; }
  fi
  if [ -f "$ADAPTERS_DIR/scripts/stage-package.sh" ]; then
    stage_adapters
  fi
}

# All plugin source dirs (each holds a manifest.json). The files/ and doc/ exclusions keep a plugin
# payload's own manifest.json (e.g. remote-screen's PWA web-app manifest under files/html/) from
# being mistaken for a plugin manifest. The staged daemon/adapter dirs need no such exclusion (their
# own path already contains "dist", which is why they get a separate find call rather than sharing
# the plugins/ tree's exclusion list).
discover_plugin_dirs() {
  find "$PLUGINS_DIR" -name manifest.json -type f \
    ! -path '*/files/*' ! -path '*/doc/*' \
    ! -path '*/dist/*' ! -path '*/node_modules/*' ! -path '*/.git/*' 2>/dev/null \
    | while read -r manifest; do dirname "$manifest"; done
  find "$DAEMON_PACKAGE_DIR" "$ADAPTERS_PACKAGE_DIR" -name manifest.json -type f 2>/dev/null \
    | while read -r manifest; do dirname "$manifest"; done
}

# Variant dirs are read regardless of release mode here: a variant's manifest shares
# its id with the online atom, so its dir must NEVER be discovered as the id's source dir: a variant
# is a channel of that id rather than a claim on it. Variants pack only by explicit path, via
# pack_variants.
all_variant_dirs() {
  [ -f "$BUNDLE_DEV_CONFIG" ] || return 0
  jq -r '.variantDirs[]?' "$BUNDLE_DEV_CONFIG" 2>/dev/null
}

# Build a name<TAB>dir map once, excluding the variant dirs.
build_plugin_map() {
  PLUGIN_MAP=$(mktemp)
  variant_exclusions=$(mktemp)
  all_variant_dirs | while read -r rel; do
    printf '%s\n' "$PLUGINS_DIR/$rel"
  done > "$variant_exclusions"
  discover_plugin_dirs | grep -vxF -f "$variant_exclusions" | while read -r dir; do
    name=$(jq -r '.name' "$dir/manifest.json" 2>/dev/null)
    [ -n "$name" ] && printf '%s\t%s\n' "$name" "$dir"
  done > "$PLUGIN_MAP"
  rm -f "$variant_exclusions"
  warn_on_contested_ids
}

# The dir whose basename IS the plugin id owns that id. Two dirs can carry a manifest with the same
# id (a plugin sitting beside its own experiment build), and find(1) hands them over in filesystem
# order, so leaving the winner to that order made this script and app-bundle.mjs disagree about which
# dir an id meant: this one then deleted the .b3 the bundler had just packed. Both sides apply this
# same rule, so an id means one dir no matter who asks. app-bundle.mjs canonicalSourcePerId is the
# other half, and scripts/test/app-bundle.test.mjs holds them to the same answer.
plugin_src_dir() {
  awk -F'\t' -v wanted="$1" '
    $1 != wanted { next }
    { dir_leaf = $2; sub(/^.*\//, "", dir_leaf) }
    dir_leaf == wanted { print $2; owner_found = 1; exit }
    first_claim == "" { first_claim = $2 }
    END { if (!owner_found && first_claim != "") print first_claim }
  ' "$PLUGIN_MAP"
}

warn_on_contested_ids() {
  awk -F'\t' '
    { claim_count[$1]++; claim_dirs[$1] = claim_dirs[$1] == "" ? $2 : claim_dirs[$1] ", " $2 }
    END {
      for (name in claim_count) if (claim_count[name] > 1)
        printf "WARNING: plugin id %s is claimed by more than one source dir (%s). Using the dir named for the id; list the others in bundle.dev.json variantDirs to pack them as channel variants.\n", name, claim_dirs[name]
    }
  ' "$PLUGIN_MAP" >&2
}

# scripts/bundle.json `bundle` is the RELEASE opt-in list of plugin ids to pack into the bundled
# index; everything else is served online (the default, fully online). bundle.dev.json adds ids that
# are bundled ONLY for dev builds (local testing), never shipped in a release. Release builds run via
# `prebuild`; everything else (predev, manual, check.sh) is treated as dev and also bundles the dev
# list. Set B3D_RELEASE=1 to force the release set. Empty merged list = bundle nothing.
BUNDLE_DEV_CONFIG="$SCRIPT_DIR/bundle.dev.json"

release_mode() {
  [ "${npm_lifecycle_event:-}" = "prebuild" ] || [ -n "${B3D_RELEASE:-}" ]
}

bundle_plugins() {
  {
    [ -f "$BUNDLE_CONFIG" ] && jq -r '.bundle[]?' "$BUNDLE_CONFIG" 2>/dev/null
    if ! release_mode && [ -f "$BUNDLE_DEV_CONFIG" ]; then
      jq -r '.bundle[]?' "$BUNDLE_DEV_CONFIG" 2>/dev/null
    fi
  } | LC_ALL=C sort -u
}

all_plugin_names() {
  bundle=$(bundle_plugins)
  [ -z "$bundle" ] && return 0
  cut -f1 "$PLUGIN_MAP" | LC_ALL=C sort -u | while read -r name; do
    printf '%s\n' "$bundle" | grep -qxF "$name" && printf '%s\n' "$name"
  done
}

check_deps() {
  for cmd in jq node; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
      echo "ERROR: '$cmd' is required but not found. Install it first." >&2
      exit 1
    fi
  done
  if [ ! -d "$B3_BUILDER_DIR" ]; then
    echo "ERROR: @bespok3d/builder is not installed. Run 'npm install' in $REPO_DIR first." >&2
    exit 1
  fi
}

# Keep exactly one .b3 per plugin: drop any same-name package whose version is not the one just
# packed. Matches on the EXACT name (stem = filename minus the trailing -version), so a plugin whose
# name is a prefix of another (force-bed-mesh vs force-bed-mesh-adaptive) is never pruned by mistake.
# One id can pack SEVERAL atoms in one run (the stable .b3 plus a dev channel-variant .b3 with its own
# version), so every packed name+version is recorded in PACKED_VERSIONS and never pruned: without it,
# whichever atom packs last deletes its sibling.
prune_old_versions() {
  name="$1"
  for candidate in "$DIST_DIR/$name"-*.b3; do
    [ -f "$candidate" ] || continue
    base=$(basename "$candidate")
    ver="${base#"$name"-}"; ver="${ver%.b3}"
    case "$ver" in [!0-9]*) continue ;; esac
    grep -qxF "$(printf '%s\t%s' "$name" "$ver")" "$PACKED_VERSIONS" 2>/dev/null && continue
    rm -f "$candidate"
  done
}

# Every .b3 in DIST_DIR goes unless a kept id names it, not only those of discovered plugins: a package
# dropped from the bundle (the retired jinni packages) is no longer discovered, and electron-builder
# ships every .b3 left here. A kept id names a file only when a version follows it, so keeping
# force-bed-mesh never keeps force-bed-mesh-adaptive.
prune_unkept_packages() {
  keep_list="$1"
  for candidate in "$DIST_DIR"/*.b3; do
    [ -f "$candidate" ] || continue
    names_kept_package "$keep_list" "$(basename "$candidate")" || rm -f "$candidate"
  done
}

names_kept_package() {
  keep_list="$1"
  package_file="$2"
  while read -r name; do
    case "$package_file" in "$name"-[0-9]*.b3) return 0 ;; esac
  done < "$keep_list"
  return 1
}

# Precheck one bundled plugin before delegating the pack: it must resolve to a source dir with a
# manifest, and a collection (kind:collection) is index-only orchestration metadata with no files/ and
# no .b3. The bake gate and the doc video cap are not here: app-bundle.mjs runs both over every plugin
# it packs, the ones not on Live it adds on its own included.
precheck_one() {
  name="$1"
  plugin_dir="$(plugin_src_dir "$name")"

  if [ ! -f "$plugin_dir/manifest.json" ]; then
    echo "ERROR: $plugin_dir/manifest.json not found" >&2
    PRECHECK_FAILED=$((PRECHECK_FAILED + 1))
    return
  fi
  if [ "$(jq -r '.kind // "plugin"' "$plugin_dir/manifest.json")" = "collection" ]; then
    echo "Skip precheck (collection, index-only): $name"
    COLLECTIONS=$((COLLECTIONS + 1))
    return
  fi
  PRECHECKED=$((PRECHECKED + 1))
}

# The manifest .name of each built variant (its id). Feeds the final prune guard so
# a variant's .b3 is not mistaken for an online-only plugin and deleted.
variant_names() {
  release_mode && return 0
  all_variant_dirs | while read -r rel; do
    manifest="$PLUGINS_DIR/$rel/manifest.json"
    [ -f "$manifest" ] && [ -d "$PLUGINS_DIR/$rel/files" ] && jq -r '.name' "$manifest" 2>/dev/null
  done
}

# Run the app's own bundler (app-bundle.mjs), which packs the .b3 set (checksummed manifest, files/,
# doc/, root Python-dep declarations) via b3-builder-as-a-library and regenerates the bundled index from
# the (possibly re-baked) manifests, so index.json always matches the packed .b3 set.
build_core() {
  channel="$1"
  # app-bundle.mjs now owns the refuse-to-pack bake gate (assertBaked); a non-zero exit means a bundled
  # plugin was unbaked (or a bake failed), so abort the build rather than ship an incomplete index.
  node "$SCRIPT_DIR/app-bundle.mjs" --source "$REPO_DIR" --workspace "$WORKSPACE_DIR" --out "$DIST_DIR" --channel "$channel" \
    || { echo "ERROR: app-bundle.mjs failed (a bundled plugin may be unbaked; see the refuse-to-pack error above)." >&2; exit 1; }
}

check_deps
WORKSPACE_DIR="$(workspace_dir)" || { echo "ERROR: could not lay out the workspace the bundle is built from." >&2; exit 1; }
if release_mode; then
  trap 'rm -rf "$WORKSPACE_DIR"' EXIT
  trap 'exit 1' INT TERM
fi
set_workspace_paths
release_mode || stage_bundled_packages
build_plugin_map

if [ $# -gt 0 ] && [ "$1" != "all" ]; then
  echo "Note: the app bundler (app-bundle.mjs) always packs the full bundled set;" >&2
  echo "      the requested name(s) ($*) do not limit this run to just them." >&2
fi

# An empty bundle.json `bundle` list means fully online (pack nothing); that is not an error.
BUNDLE_EMPTY=$([ -z "$(bundle_plugins)" ] && echo 1 || true)

mkdir -p "$DIST_DIR"

PRECHECKED=0
COLLECTIONS=0
PRECHECK_FAILED=0

names_file=$(mktemp)
all_plugin_names > "$names_file"
while read -r name; do
  precheck_one "$name"
done < "$names_file"
rm -f "$names_file"


# Nothing prechecked and no collection either, while the bundle is configured non-empty: every bundled
# id silently failed to resolve to a source dir (a typo, a renamed/removed plugin). That is a
# misconfiguration, not a valid "fully online" state (BUNDLE_EMPTY covers that one), so fail loudly
# instead of shipping an index quietly missing the plugin(s) that should have been there.
if [ "$PRECHECKED" -eq 0 ] && [ "$COLLECTIONS" -eq 0 ] && [ -z "$BUNDLE_EMPTY" ]; then
  echo "ERROR: bundle.json/bundle.dev.json name plugin(s) but none resolved to a source dir." >&2
  rm -f "$PLUGIN_MAP"
  exit 1
fi

if [ "$PRECHECK_FAILED" -gt 0 ]; then
  echo "ERROR: $PRECHECK_FAILED bundled plugin(s) have no manifest; not building." >&2
  rm -f "$PLUGIN_MAP"
  exit 1
fi

if release_mode; then
  build_core release
else
  build_core dev
fi

# name<TAB>version of every package the bundler just packed; prune_old_versions keeps these (see its
# comment) and drops any other version of the same name still sitting in DIST_DIR. The bundler writes
# this list itself because only it knows the packed set: the plugins not on Live it adds on its own,
# and the -dev.N build number it gives each unreleased plugin, which no source manifest carries.
PACKED_VERSIONS="$DIST_DIR/packed-versions.tsv"

cut -f1 "$PACKED_VERSIONS" | LC_ALL=C sort -u | while read -r name; do
  prune_old_versions "$name"
done

# Drop every .b3 no kept id names; the online ones are served from the index. The keep set is the bundle
# id-list, the dev-only variant ids (whose .b3 would otherwise look online-only and be deleted) and every
# id the bundler just packed (the plugins not on Live it adds on its own included).
keep_file=$(mktemp)
{ bundle_plugins; variant_names; cut -f1 "$PACKED_VERSIONS"; } | LC_ALL=C sort -u > "$keep_file"
prune_unkept_packages "$keep_file"
rm -f "$keep_file" "$PLUGIN_MAP"

echo ""
echo "Prechecked: $PRECHECKED  Collections: $COLLECTIONS  Bundle empty: ${BUNDLE_EMPTY:-0}"
