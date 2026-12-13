// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { Disclosure } from './Disclosure'

export default { title: 'Common / Disclosure' }

export function Closed() {
  return <Disclosure label="Technical details"><pre className="log-output mono">connect ETIMEDOUT 192.168.0.12:4269</pre></Disclosure>
}
