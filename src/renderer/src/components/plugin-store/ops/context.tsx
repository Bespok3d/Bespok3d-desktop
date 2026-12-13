// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { createContext, useContext, type ReactNode } from 'react'
import type { StoreOps } from './useStoreOps'

const StoreOpsContext = createContext<StoreOps | null>(null)

export function StoreOpsProvider({ ops, children }: { ops: StoreOps; children: ReactNode }) {
  return <StoreOpsContext.Provider value={ops}>{children}</StoreOpsContext.Provider>
}

// Null outside a store: a panel opened on its own (a story, a test) then runs its own ops.
export function useStoreOpsContext(): StoreOps | null {
  return useContext(StoreOpsContext)
}
