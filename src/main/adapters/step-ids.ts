// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The adapter steps the app runs by name, outside an adapter's own enrollment order. Every adapter
// names its steps this way, so these ids are part of the contract between the app and an adapter.

// Puts the daemon and the adapter's jinni on the printer.
export const DAEMON_DEPLOY_STEP_ID = 'deploy-daemon'

// Starts, or restarts, the daemon on the printer.
export const DAEMON_START_STEP_ID = 'start-daemon'

// Puts only the adapter's jinni on the printer.
export const JINNI_DEPLOY_STEP_ID = 'deploy-jinni'

// Installs the packages of the daemon already on the printer, from the files that daemon brought.
export const DAEMON_VENV_REFRESH_STEP_ID = 'refresh-daemon-venv'

// Installs the printer's boot script that starts bespok3d, from the daemon now on the printer. An
// adapter whose printer starts bespok3d some other way has no such step.
export const BOOT_SCRIPT_DEPLOY_STEP_ID = 'deploy-s99'

// Answers whether the printer is set up AND that setup will persist: the device's write layer is
// intact and our workspace is present. It throws when not, which is what goes false after a firmware
// OTA wipes the overlay, exactly when a daemon repair would not survive a reboot.
export const VERIFY_ENROLLED_STEP_ID = 'verify-enrolled'

// Logs one line of what is wrong with the daemon, as "Diagnosis: <text>", shown before a repair.
export const DIAGNOSE_DAEMON_STEP_ID = 'diagnose-daemon'

// Steps that only look at the printer. Running one proves nothing about how to take the printer back
// to stock, so it never replaces the copy kept for that.
export const REPORT_ONLY_STEP_IDS: ReadonlySet<string> = new Set([VERIFY_ENROLLED_STEP_ID, DIAGNOSE_DAEMON_STEP_ID])
