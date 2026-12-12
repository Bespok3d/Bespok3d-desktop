// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The real plugin manifests the tests assert on, read from the plugin repos at the commits pinned in
// pinned-sources.json. CI and a clone of this repo alone read the same manifests as the workspace, so
// these tests never stand down.
import { pluginManifestsAtPins } from '../../../main/pinned-source.test.helpers'

export const PLUGIN_MANIFESTS = pluginManifestsAtPins()
