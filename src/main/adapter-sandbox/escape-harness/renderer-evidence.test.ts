// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The page visibility read can wait seconds for the renderer, and a scenario's renderer may be gone
// by the time it answers. The sandbox state the kernel shows must be read before that wait, or the
// Linux report loses the seccomp filter and the namespaces it should show.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { WebContents } from 'electron'

const renderer = { gone: false }
const RENDERER_PID = 4242
const SECCOMP_LINE = 'Seccomp:\t2'
const RENDERER_NAMESPACE = 'pid:[4026532001]'

function readWhileRendererRuns<Result>(result: Result): Result {
  if (renderer.gone) throw new Error('No such file or directory')

  return result
}

vi.mock('electron', () => ({ webContents: {} }))
vi.mock('fs', () => ({
  readFileSync: () => readWhileRendererRuns(`Name:\tadapter\n${SECCOMP_LINE}\n`),
  readlinkSync: () => readWhileRendererRuns(RENDERER_NAMESPACE),
}))

const { rendererEvidence } = await import('./renderer-evidence')

function endWhileReadingVisibility(): Promise<string> {
  renderer.gone = true

  return Promise.resolve('visible')
}

// A renderer that ends while its page visibility is being read, as a scenario's renderer can.
function rendererEndingDuringVisibilityRead(): WebContents {
  return { getOSProcessId: () => RENDERER_PID, executeJavaScriptInIsolatedWorld: endWhileReadingVisibility } as unknown as WebContents
}

describe('renderer evidence', () => {
  const realPlatform = process.platform

  beforeEach(() => {
    renderer.gone = false
    Object.defineProperty(process, 'platform', { value: 'linux' })
  })
  afterEach(() => {
    Object.defineProperty(process, 'platform', { value: realPlatform })
  })

  it('reads the sandbox state before the page visibility, while the renderer still runs', async () => {
    const evidence = await rendererEvidence(rendererEndingDuringVisibilityRead())

    expect(evidence.statusLines).toEqual([SECCOMP_LINE])
    expect(evidence.pidNamespace).toBe(RENDERER_NAMESPACE)
    expect(evidence.pageVisibility).toBe('visible')
  })
})
