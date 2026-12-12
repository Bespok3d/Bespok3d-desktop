// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Plugin } from '../../../../data/types'
import { failedDependencyId } from '../../../../../../main/store/dependency-failed'

// A dependency the catalog no longer lists is still named, and nothing the install window reads of the
// picked plugin (its settings, version, publisher, repository) is passed off as the dependency's.
function unlistedPlugin(picked: Plugin, dependencyId: string): Plugin {
  return { ...picked, id: dependencyId, name: dependencyId, title: dependencyId, version: 'unknown', publisher: 'unknown', config: undefined, sources: [] }
}

// The plugin that actually did not install. When a dependency failed, the window is about the
// dependency: its name heads the window, its settings are the ones named, its repository gets the
// report. The plugin the user picked only waited on it.
export function failedPlugin(picked: Plugin, catalogPlugins: readonly Plugin[], errorMsg: string): Plugin {
  const dependencyId = failedDependencyId(errorMsg)
  if (!dependencyId) return picked

  return catalogPlugins.find((candidate) => candidate.id === dependencyId) ?? unlistedPlugin(picked, dependencyId)
}
