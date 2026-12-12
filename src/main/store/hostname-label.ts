// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// The config type of a setting that names the printer on a network, as a manifest writes it. Main and
// the store forms read the same spelling from here.
export const HOSTNAME_TYPE = 'hostname'

const MAX_LABEL_BYTES = 63
// In Tailscale's order: each is trimmed once, one after the other.
const COMMON_LOCAL_SUFFIXES = ['.local', '.localdomain', '.lan']
const EDGE_NON_ALPHANUMERIC_START = /^[^A-Za-z0-9]+/
const EDGE_NON_ALPHANUMERIC_END = /[^A-Za-z0-9]+$/
const SEPARATOR = /^[ .@_]$/
const LABEL_CHARACTER = /^[A-Za-z0-9-]$/

function withoutSuffix(name: string, suffix: string): string {
  return name.endsWith(suffix) ? name.slice(0, -suffix.length) : name
}

function labelCharacter(character: string): string {
  if (SEPARATOR.test(character)) return '-'

  return LABEL_CHARACTER.test(character) ? character.toLowerCase() : ''
}

// One character per UTF-8 byte, cut at the label limit, the way Tailscale counts and cuts. A byte of
// a non-ASCII letter becomes a character no rule keeps, so it is dropped like Tailscale drops it.
function firstLabelBytes(typed: string): string {
  const bytes = Array.from(new TextEncoder().encode(typed)).slice(0, MAX_LABEL_BYTES)

  return bytes.map((byte) => String.fromCharCode(byte)).join('')
}

// The machine name a network takes from a typed name: Tailscale's own SanitizeHostname
// (util/dnsname), so the field shows the name the device list and MagicDNS will. A trailing .local,
// .localdomain or .lan goes; then at most 63 bytes of lowercase letters, digits and hyphens,
// starting and ending with a letter or a digit; a space, dot, @ or _ inside the name becomes a
// hyphen and any other character is dropped. Empty when nothing is left.
export function hostnameLabel(typed: string): string {
  const withinLength = firstLabelBytes(COMMON_LOCAL_SUFFIXES.reduce(withoutSuffix, typed))
  const trimmed = withinLength.replace(EDGE_NON_ALPHANUMERIC_START, '').replace(EDGE_NON_ALPHANUMERIC_END, '')

  return Array.from(trimmed).map(labelCharacter).join('')
}
