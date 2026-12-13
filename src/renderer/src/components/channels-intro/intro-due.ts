// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

export interface IntroMoment {
  introSeen: boolean | undefined
  printerCount: number
  usageQuestionSettled: boolean
}

// The channels question waits for the first-run screens: the printer setup (no printer yet means the
// user is still on it) and the usage-reporting question, so two first-run questions never stack.
export function introDue(moment: IntroMoment): boolean {
  if (moment.introSeen) return false
  if (moment.printerCount === 0) return false

  return moment.usageQuestionSettled
}
