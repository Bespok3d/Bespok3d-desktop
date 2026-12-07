// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Daemon and jinni compatibility: what the printer reports, what a package demands, and what the app
// refuses when the two do not meet.
export type { ReportedPair } from './floors'
export { reportedDaemonVersion, askPrinterCompat } from './reported'
export { assertPrinterMeetsPackageFloors, assertPackageFitsPair } from './guard'
export {
  assertNotADaemonDowngrade,
  assertPrinterNotPrinting,
  assertPairLandedTogether,
} from './move-guard'
export { keepingNewerInstalledDaemon } from './installed-daemon'
