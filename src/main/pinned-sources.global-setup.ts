// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Fetching a pinned repo the first time takes longer than one test may run, so every pin is fetched
// once here, before the test workers start, and each drift guard then reads a local clone.
import { pinnedSource } from '@bespok3d/tooling/pinned-source.mjs'
import { PINS_FILE, pinNames } from './pinned-source.test.helpers'

export default function fetchEveryPinnedRepo(): void {
  pinNames().forEach((pinName) => pinnedSource(PINS_FILE, pinName))
}
