// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Remembers the first sign that the sandbox died, so a loss during page load still reaches the job
// that is created only after the load.
export class LossWatch {
  readonly whenLost: Promise<string>
  private reason: string | null = null
  private listener: ((reason: string) => void) | null = null
  private resolveLost: (reason: string) => void = () => undefined

  constructor() {
    this.whenLost = new Promise((resolve) => {
      this.resolveLost = resolve
    })
  }

  report(reason: string): void {
    if (this.reason !== null) return
    this.reason = reason
    this.resolveLost(reason)
    this.listener?.(reason)
  }

  onLost(listener: (reason: string) => void): void {
    this.listener = listener
    if (this.reason !== null) listener(this.reason)
  }
}
