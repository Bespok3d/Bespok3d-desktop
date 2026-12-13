// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { PluginCategoryIcon, CAT_ICONS } from './PluginCategoryIcon'

export default { title: 'Plugin store / Category icon' }

// Every category the lists know, then one they do not, which falls back to the plain chip tile.
const CATEGORIES = [...Object.keys(CAT_ICONS), 'unknown-category']

export function EveryCategory() {
  return (
    <div className="u-row u-gap-3">
      {CATEGORIES.map((category) => <PluginCategoryIcon key={category} category={category} size={24} />)}
    </div>
  )
}
