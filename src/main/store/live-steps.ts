// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PhaseStep } from '../daemon-client/feeds/install-progress'

// The steps the app itself announces. Each names a "progress.<key>" text the window shows in the
// user's language, so main sends the key and its values, never an English sentence.
export const APP_STEP_KEYS = [
  'installing_dependency', 'sending', 'updating_list', 'removing', 'refreshing_installed', 'updating_config', 'refreshing',
] as const

export type AppStepKey = (typeof APP_STEP_KEYS)[number]

export type LiveStep =
  | { kind: 'app'; key: AppStepKey; values?: Record<string, string> }
  | ({ kind: 'phase' } & PhaseStep)
