// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// The form's adapter when none is chosen yet, and the select's prompt option.
export const NO_ADAPTER = ''

// An adapter pulled from the lists after the user chose it is no choice at all: enrollment would fail
// to find it.
export function isListedAdapter(adapters: AdapterInfo[], adapterId: string): boolean {
  return adapters.some((adapter) => adapter.id === adapterId)
}
