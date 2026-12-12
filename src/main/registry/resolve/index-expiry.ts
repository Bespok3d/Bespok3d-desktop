// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A signed list carries the date it stops being good. Without it, anyone in the way could keep
// serving an old signed copy for ever and hide every newer release behind it. A list with no end date
// is an older list and still loads.

export function whyTheListExpired(index: { expires?: unknown }, now: Date): string | null {
  if (index.expires === undefined) return null
  const endsAt = typeof index.expires === 'string' ? Date.parse(index.expires) : Number.NaN
  if (Number.isNaN(endsAt)) return 'The list gives an end date that cannot be read'
  if (endsAt > now.getTime()) return null

  return `The list ran out of date on ${index.expires}`
}
