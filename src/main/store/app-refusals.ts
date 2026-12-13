// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { literalPatternSource } from '../regexp-literal'

// The sentences the app refuses a package or an adapter with, written once, plus the one that says a
// plugin only waited on a dependency it cannot name (not a refusal of that plugin, but translated the
// same way). Only an Error's message crosses to the window, so the window reads a sentence back against
// these same templates to say it in the user's language; a sentence that matches none is shown as it
// came. It imports nothing but a leaf on purpose: the renderer imports it directly, as it does
// package-refused.ts.
export const APP_REFUSALS = {
  unreadable_archive: 'the package for "{plugin}" is not a readable .b3 archive, so it was not installed',
  no_manifest: 'the package for "{plugin}" has no manifest.json, so nothing about it can be verified',
  other_plugin: 'the package served for "{plugin}" contains plugin "{other}" instead, so it was not installed',
  older_version: 'the package served for "{plugin}" is version {version}, older than the listed {listed}, so it was not installed',
  no_signed_files: 'the signed package for "{plugin}" lists no files, so its signature covers nothing that would be installed',
  unreadable_package: 'the package for "{plugin}" could not be read ({problem}), so it was not installed',
  hidden_root: 'the package for "{plugin}" runs something as root, which its listing says it does not, so it was not installed',
  untrusted_signature: 'the signature on the package for "{plugin}" does not check out against any key this app trusts, so it was not installed',
  dependency_unnamed: 'not installed because a plugin it needs was not installed either',
  adapter_no_version: 'the adapter "{adapter}" names no version, so it was not loaded',
  adapter_unreadable_archive: 'the adapter "{adapter}" is not a readable .b3 archive, so it was not loaded',
  adapter_file_too_large: 'the adapter "{adapter}" carries a {file} too large to be one, so it was not loaded',
  adapter_no_signed_manifest: 'the adapter "{adapter}" carries no signed manifest, so it was not loaded',
  adapter_not_org_signed: 'the adapter "{adapter}" is not signed by the Bespok3d key, so it was not loaded',
  adapter_unreadable_manifest: 'the adapter "{adapter}" has an unreadable manifest, so it was not loaded',
  adapter_other_adapter: 'the adapter "{adapter}" package contains "{other}" instead, so it was not loaded',
  adapter_other_version: 'the adapter "{adapter}" package is version {version}, not the chosen {chosen}, so it was not loaded',
  adapter_unlisted_file: 'the adapter "{adapter}" carries {file}, which its signed files list does not name, so it was not loaded',
  adapter_file_mismatch: 'the adapter "{adapter}" file {file} does not match its signed sha256, so it was not loaded',
  adapter_no_client: 'the adapter "{adapter}" names no client bundle in its files, so it was not loaded',
  adapter_no_title: 'the adapter "{adapter}" carries no title or fingerprint, so it was not loaded',
  adapter_not_an_adapter: 'the adapter "{adapter}" package is not an adapter, so it was not loaded',
  adapter_unreadable_sdk: 'the adapter "{adapter}" has no readable adapter SDK version, so it was not loaded',
  adapter_unsupported_sdk: 'the adapter "{adapter}" needs adapter SDK {sdk}, which this app cannot serve, so it was not loaded',
  adapter_unreadable_discovery: 'the adapter "{adapter}" has an unreadable discovery list, so it was not loaded',
  adapter_no_description: 'the adapter "{adapter}" carries no readable adapter description, so it was not loaded',
  adapter_unserved_step: 'the adapter "{adapter}" names a step {step} its client does not serve, so it was not loaded',
} as const

export type AppRefusalId = keyof typeof APP_REFUSALS
export type AppRefusalParams = Readonly<Record<string, string>>

export interface AppRefusal {
  id: AppRefusalId
  params: AppRefusalParams
}

interface RefusalPattern {
  id: AppRefusalId
  sentence: RegExp
  paramNames: string[]
}

const PLACEHOLDER = /\{(\w+)\}/
const ALL_PLACEHOLDERS = new RegExp(PLACEHOLDER.source, 'g')
const PARAM_VALUE = '([\\s\\S]+?)'

// One pass, so a value that itself reads like "{plugin}" is written as it is.
export function appRefusalText(id: AppRefusalId, params: AppRefusalParams): string {
  return APP_REFUSALS[id].replace(ALL_PLACEHOLDERS, (placeholder, paramName: string) => (Object.hasOwn(params, paramName) ? params[paramName] : placeholder))
}

// Splitting on a capturing pattern leaves the literals at even places and the param names at odd ones.
function refusalPattern(id: AppRefusalId): RefusalPattern {
  const parts = APP_REFUSALS[id].split(PLACEHOLDER)
  const source = parts.map((part, partIndex) => (partIndex % 2 === 1 ? PARAM_VALUE : literalPatternSource(part))).join('')

  return { id, sentence: new RegExp(`^${source}$`), paramNames: parts.filter((part, partIndex) => partIndex % 2 === 1) }
}

const REFUSAL_PATTERNS: readonly RefusalPattern[] = (Object.keys(APP_REFUSALS) as AppRefusalId[]).map(refusalPattern)

function refusalFrom(pattern: RefusalPattern, sentence: string): AppRefusal {
  const values = pattern.sentence.exec(sentence)?.slice(1) ?? []

  return { id: pattern.id, params: Object.fromEntries(pattern.paramNames.map((paramName, paramIndex) => [paramName, values[paramIndex]])) }
}

// The refusal a sentence was written from, or null when the app did not write it.
export function appRefusalOf(sentence: string): AppRefusal | null {
  const pattern = REFUSAL_PATTERNS.find((candidate) => candidate.sentence.test(sentence))

  return pattern ? refusalFrom(pattern, sentence) : null
}
