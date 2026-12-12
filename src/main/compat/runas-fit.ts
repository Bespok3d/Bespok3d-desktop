// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether this printer has a user for every kind of user a package's services run as. The printer's
// own install refuses such a package too, but only once the package has been downloaded and sent: the
// list says which kinds a package needs, so the app can say no before either. The decision is
// `@bespok3d/contract`'s `runas` module; this file only reads the list's field and says the sentence.
import { unmappedRunasClasses } from '@bespok3d/contract'

function isClassName(runasClass: unknown): runasClass is string {
  return typeof runasClass === 'string'
}

// The kinds of user the list says this package runs as. A list built before the builder stamped the
// field says nothing, and nothing is refused on it: the printer's install still checks.
function listedRunasClasses(runasClasses: unknown): string[] {
  if (!Array.isArray(runasClasses)) return []

  return runasClasses.filter(isClassName)
}

// Whether the package needs anything from this printer at all: root needs no user to be mapped, so a
// package that runs only as root is never refused and the printer need not be asked.
export function needsMappedRunasUser(runasClasses: unknown): boolean {
  return unmappedRunasClasses(listedRunasClasses(runasClasses), []).length > 0
}

// The first daemon that runs a service as the user its kind maps to. An older one ignores `runas` and
// runs every service as root, and its capability flags say nothing about users, so a package that needs
// a mapped user takes this as its daemon floor: the owner is told to update the printer, the way any
// other daemon floor tells him.
export const RUNAS_DAEMON_FLOOR = '0.16.0'

// Why this package must not be installed on this printer, or null when it may. A printer that did not
// answer refuses nothing, the way a version it did not report refuses nothing.
export function packageRunasRefusal(
  packageName: string,
  runasClasses: unknown,
  printerFlags: readonly string[] | null,
): string | null {
  if (printerFlags === null) return null
  const unmapped = unmappedRunasClasses(listedRunasClasses(runasClasses), printerFlags)
  if (unmapped.length === 0) return null

  return `${packageName} needs to run a service as a kind of user this printer's support package does ` +
    `not offer (${unmapped.join(', ')}). A newer printer support package may add it.`
}
