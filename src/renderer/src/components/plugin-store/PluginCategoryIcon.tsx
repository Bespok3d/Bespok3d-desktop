// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ComponentType } from 'react'
import type { IconProps } from '../../design-system/icons'
import { IconCamera, IconSpool, IconScreen, IconChip, IconGlobe, IconSliders, IconBolt, IconSettings, IconLayers } from '../../design-system/icons'
import cx from '../../utils/cx'

export const CAT_ICONS: Record<string, ComponentType<IconProps>> = {
  camera: IconCamera, filament: IconSpool, screen: IconScreen, ui: IconGlobe,
  tuning: IconSliders, sensors: IconBolt, system: IconSettings, printing: IconLayers,
}
const CAT_CLASS: Record<string, string> = {
  camera: 'cam', filament: 'fil', screen: 'scr', ui: 'ui',
  tuning: 'tun', sensors: 'sen', system: 'sys', printing: 'prn',
}

// A category the app does not know yet still gets an icon and a colour: the chip on the neutral tint.
export function categoryIcon(category: string): ComponentType<IconProps> {
  return CAT_ICONS[category] ?? IconChip
}
export function categoryClass(category: string): string {
  return CAT_CLASS[category] ?? 'mac'
}

// The tinted tile a plugin shows wherever it is listed: its category's icon on its category's colour.
export function PluginCategoryIcon({ category, size }: { category: string; size: number }) {
  const CategoryIcon = categoryIcon(category)

  return (
    <div className={cx('card-icon', categoryClass(category))}>
      <CategoryIcon size={size} />
    </div>
  )
}
