// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { join } from 'path'
import { fileURLToPath } from 'url'
import { loadFixture } from './fixture'

// The loader knows no device, so it is tested on a made-up adapter of its own. A real adapter's
// fixture lives in that adapter's repo, whose own gate checks every path in it against its paths.json.
const SAMPLE_ADAPTER_DIR = fileURLToPath(new URL('./__fixtures__/sample-adapter', import.meta.url))

describe('loadFixture (adapter test contract)', () => {
  it('resolves path placeholders against the adapter paths.json', () => {
    const fixture = loadFixture(SAMPLE_ADAPTER_DIR)
    expect(fixture.postEnroll.dirs).toContain('/opt/acme/b3d/bin')
    expect(fixture.postEnroll.files).toContain('/opt/acme/b3d/auth/acl.json')
    expect(fixture.skeleton.dirs).toContain('/opt/acme/klipper/klippy/extras')
    expect(fixture.daemonVenvDir).toBe('/opt/acme/b3d/venv')
  })

  it('resolves the longest placeholder first, so $BESPOK3D_KLIPPER is not read as $BESPOK3D', () => {
    const fixture = loadFixture(SAMPLE_ADAPTER_DIR)
    expect(fixture.postEnroll.dirs).toContain('/opt/acme/config/b3d/klipper')
  })

  it('keeps placeholder-free paths and carries ssh, file content and the seed folder verbatim', () => {
    const fixture = loadFixture(SAMPLE_ADAPTER_DIR)
    expect(fixture.skeleton.dirs).toContain('/etc/init.d')
    expect(fixture.postEnroll.files).toContain('/etc/init.d/S99bespok3d')
    expect(fixture.ssh.port).toBe(2222)
    expect(fixture.skeleton.files).toContainEqual({ path: '/etc/FULLVERSION', content: '9.9.9_20260101000000' })
    expect(fixture.seedDir).toBe(join(SAMPLE_ADAPTER_DIR, 'testkit', 'skeleton'))
  })

  it('leaves no unresolved placeholders in any resolved path', () => {
    const fixture = loadFixture(SAMPLE_ADAPTER_DIR)
    const allPaths = [...fixture.postEnroll.dirs, ...fixture.postEnroll.files, ...fixture.skeleton.dirs]
    allPaths.forEach((path) => expect(path).not.toContain('$'))
  })
})
