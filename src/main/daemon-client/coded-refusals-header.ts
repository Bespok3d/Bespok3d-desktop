// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { CODED_REFUSALS_HEADER } from '@bespok3d/contract'

// The daemon hands an app that does not send this header the English sentence of every refusal,
// so an older app never shows the raw code. This app reads the codes and words them per language.
// The daemon calls and feeds send it; the access request and the license offer do not, because the
// daemon refuses nothing on those two routes with a code.
export const READS_CODED_REFUSALS: Readonly<Record<string, string>> = { [CODED_REFUSALS_HEADER]: '1' }
