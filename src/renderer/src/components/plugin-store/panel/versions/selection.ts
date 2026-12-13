// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { Plugin, PluginSource, ReleaseChannel } from '../../../../data/types'
import { defaultSelectedVariant } from '../derive'
import { sourceKey } from '../tabs/sources'

interface VariantSelection {
  selectedKey?: string
  selectedVariant?: PluginSource
  selectKey: (key: string) => void
  // Selects a variant when there is one; a channel that offers nothing leaves the choice as it was.
  selectVariant: (variant?: PluginSource) => void
}

function startKey(plugin: Plugin, ceiling: ReleaseChannel, disabledChannels: ReleaseChannel[], installedSource: string | undefined, installedChannel: ReleaseChannel | undefined, requestedKey: string | undefined): string | undefined {
  const requestedVariant = plugin.sources.find((source) => sourceKey(source) === requestedKey)
  const startVariant = requestedVariant ?? defaultSelectedVariant(plugin, ceiling, disabledChannels, installedSource, installedChannel)

  return startVariant && sourceKey(startVariant)
}

// Which variant (registryUrl x channel) the panel installs: the requested one when the plugin offers it,
// else the installed one, else what the channel this plugin follows installs.
export function useVariantSelection(plugin: Plugin, ceiling: ReleaseChannel, disabledChannels: ReleaseChannel[], installedSource: string | undefined, installedChannel: ReleaseChannel | undefined, requestedKey: string | undefined): VariantSelection {
  const [selectedKey, setSelectedKey] = useState(() => startKey(plugin, ceiling, disabledChannels, installedSource, installedChannel, requestedKey))
  const selectedVariant = plugin.sources.find((source) => sourceKey(source) === selectedKey)
  function selectVariant(variant?: PluginSource) {
    if (variant) setSelectedKey(sourceKey(variant))
  }

  return { selectedKey, selectedVariant, selectKey: setSelectedKey, selectVariant }
}
