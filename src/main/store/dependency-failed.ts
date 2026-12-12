// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Marks an install that stopped because a dependency did not install, and names that dependency. Only
// the Error's message crosses Electron's IPC, so the name rides in the message for the install window
// to read. Kept import-free on purpose: the renderer imports it directly, as it does package-refused.ts.
export const DEPENDENCY_FAILED_PREFIX = 'DEPENDENCY_FAILED: '

const FAILED_DEPENDENCY = new RegExp(`${DEPENDENCY_FAILED_PREFIX}([^:\\s]+): `)

// The dependency's own reason stays whole after its name, so every marker inside it still reads.
export function dependencyFailedMessage(dependencyId: string, reason: string): string {
  return `${DEPENDENCY_FAILED_PREFIX}${dependencyId}: ${reason}`
}

// The dependency a failed install stopped on, or null when the plugin failed for its own reason.
export function failedDependencyId(message: string): string | null {
  return FAILED_DEPENDENCY.exec(message)?.[1] ?? null
}

// The failure as the user reads it: the dependency's name is already the window's heading, so the
// marker carrying it is taken out and the dependency's own reason stays.
export function withoutDependencyMarker(message: string): string {
  return message.replace(FAILED_DEPENDENCY, '')
}
