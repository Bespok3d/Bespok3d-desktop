// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ protocol: {} }))

import { ADAPTER_PAGE_URL, clientResponse, isAdapterUrl } from './scheme'

const CLIENT_SOURCE = 'globalThis.adapterLoaded = true'

describe('adapter client scheme', () => {
  it('serves the host page that loads only the client script, under a deny-all policy', async () => {
    const response = clientResponse(ADAPTER_PAGE_URL, CLIENT_SOURCE)
    const policy = response.headers.get('content-security-policy') ?? ''

    expect(await response.text()).toContain('<script src="client.js"></script>')
    expect(policy).toContain("default-src 'none'")
    expect(policy).toContain("script-src 'self'")
  })

  it('serves the client source as script with the same policy', async () => {
    const response = clientResponse('b3d-adapter://client/client.js', CLIENT_SOURCE)

    expect(await response.text()).toBe(CLIENT_SOURCE)
    expect(response.headers.get('content-type')).toContain('text/javascript')
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'")
  })

  // Only two exact paths are served, so no spelling of a way up can reach another file.
  it.each([
    'b3d-adapter://client/%2e%2e%2fsecrets.json',
    'b3d-adapter://client/..%2fsecrets.json',
    'b3d-adapter://client/..%5csecrets.json',
    'b3d-adapter://client/..\\secrets.json',
    'b3d-adapter://client/%2e%2e/secrets.json',
    'b3d-adapter://client/other.js',
    'b3d-adapter://elsewhere/client.js',
  ])('answers %s with not found', (requestUrl) => {
    expect(clientResponse(requestUrl, CLIENT_SOURCE).status).toBe(404)
  })

  it('tells its own URLs from any other', () => {
    expect(isAdapterUrl(ADAPTER_PAGE_URL)).toBe(true)
    expect(isAdapterUrl('https://192.0.2.10/')).toBe(false)
    expect(isAdapterUrl('file:///etc/passwd')).toBe(false)
  })
})
