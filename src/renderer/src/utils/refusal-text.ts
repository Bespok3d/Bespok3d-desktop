// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { decodedRefusal, isKnownRefusal, type CodedRefusal, type RefusalCode, type RefusalParam } from '@bespok3d/contract'
import type { TFunction } from '../i18n'
import { blockedActionsSummary } from './blocked-actions'

// The printer refuses with a code plus parameters and an English sentence (bespok3d-contract). The
// app shows the sentence in the user's language; the English one is only for a code this app does
// not know yet, from a newer printer.

const SIDE_KEYS: Record<string, string> = {
  jinni: 'refusal.side.jinni',
  daemon: 'refusal.side.daemon',
}

function sideWords(t: TFunction, side: string): string {
  const sideKey = SIDE_KEYS[side]

  return sideKey === undefined ? side : t(sideKey)
}

function quotedList(names: readonly string[]): string {
  return names.map((name) => `"${name}"`).join(', ')
}

function paramWords(t: TFunction, paramName: string, value: RefusalParam): string {
  if (typeof value === 'string') return paramName === 'side' ? sideWords(t, value) : value
  if (paramName === 'actions') return blockedActionsSummary(t, value)
  if (paramName === 'users') return quotedList(value)

  return value.join(', ')
}

function translatedParams(
  t: TFunction,
  params: Readonly<Record<string, RefusalParam>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(params).map(([paramName, value]) => [paramName, paramWords(t, paramName, value)]),
  )
}

const RUNAS_UNMAPPED: RefusalCode = 'runas_unmapped'

// Several users need the plural sentence; every other refusal reads one way whatever its params.
function refusalKey(refusal: CodedRefusal): string {
  const users = refusal.params.users
  if (refusal.code === RUNAS_UNMAPPED && Array.isArray(users) && users.length > 1) return 'refusal.runas_unmapped_many'

  return `refusal.${refusal.code}`
}

// The user's-language sentence of a coded refusal found in `text`, or null when `text` holds none.
export function codedRefusalText(t: TFunction, text: string): string | null {
  const refusal = decodedRefusal(text)
  if (refusal === null) return null
  if (!isKnownRefusal(refusal)) return refusal.message

  return t(refusalKey(refusal), translatedParams(t, refusal.params))
}

// The printer's own English sentence of a coded refusal in `text`, or `text` unchanged: for the
// technical details and the shareable report, which keep the printer's words but never its JSON.
export function refusalMessage(text: string): string {
  return decodedRefusal(text)?.message ?? text
}

// `text` as the user should read it: a coded refusal translated, anything else unchanged.
export function refusalText(t: TFunction, text: string): string {
  return codedRefusalText(t, text) ?? text
}
