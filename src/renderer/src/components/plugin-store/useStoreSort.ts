// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { SortDir, SortKey } from './browse/filters'

export function useStoreSort() {
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  function onSort(key: SortKey) {
    if (key === sortKey) return setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    setSortKey(key)
    setSortDir(key === 'name' ? 'asc' : 'desc')
  }

  return { sortKey, sortDir, onSort }
}
