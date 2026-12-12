// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The adapters enrollments are using right now. A printer is saved only when its enrollment ends, so
// until then nothing else says its adapter is in use, and the catalogue refresh must not remove it.
const ENROLLMENTS_PER_ADAPTER = new Map<string, number>()

export async function whileEnrolling<Result>(adapterId: string, enrollment: () => Promise<Result>): Promise<Result> {
  ENROLLMENTS_PER_ADAPTER.set(adapterId, (ENROLLMENTS_PER_ADAPTER.get(adapterId) ?? 0) + 1)
  try {
    return await enrollment()
  } finally {
    endEnrollment(adapterId)
  }
}

export function adaptersBeingEnrolled(): string[] {
  return [...ENROLLMENTS_PER_ADAPTER.keys()]
}

function endEnrollment(adapterId: string): void {
  const stillEnrolling = (ENROLLMENTS_PER_ADAPTER.get(adapterId) ?? 1) - 1
  if (stillEnrolling > 0) ENROLLMENTS_PER_ADAPTER.set(adapterId, stillEnrolling)
  else ENROLLMENTS_PER_ADAPTER.delete(adapterId)
}
