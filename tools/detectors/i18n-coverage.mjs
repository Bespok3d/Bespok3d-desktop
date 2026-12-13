// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether a component localizes its prose, for the i18n_components_zero_t metric (no deps).

const T_CALL = /\bt\(/
// A component that takes t from the localizer uses it, or eslint fails it for an unused variable: handed
// to a text helper, as in phaseName(t, id), it translates through that helper. A variable that only
// happens to be called t, as in tools.map((t) => ...), does not come from the localizer.
const T_FROM_LOCALIZER = /\{\s*t\s*[,}][^}]*\}?\s*=\s*useI18n\(\)/

export function translatesText(componentSource) {
  return T_CALL.test(componentSource) || T_FROM_LOCALIZER.test(componentSource)
}
