// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { APP_REFUSALS, appRefusalOf, appRefusalText, type AppRefusalId } from './app-refusals'

// One sample of every refusal, with the sentence the app wrote for it before the sentences were kept in one place.
const SAMPLES: ReadonlyArray<{ id: AppRefusalId; params: Record<string, string>; sentence: string }> = [
  { id: 'unreadable_archive', params: { plugin: 'camera' }, sentence: 'the package for "camera" is not a readable .b3 archive, so it was not installed' },
  { id: 'no_manifest', params: { plugin: 'camera' }, sentence: 'the package for "camera" has no manifest.json, so nothing about it can be verified' },
  { id: 'other_plugin', params: { plugin: 'camera', other: 'rfid' }, sentence: 'the package served for "camera" contains plugin "rfid" instead, so it was not installed' },
  { id: 'older_version', params: { plugin: 'camera', version: '1.0.0', listed: '1.2.0' }, sentence: 'the package served for "camera" is version 1.0.0, older than the listed 1.2.0, so it was not installed' },
  { id: 'no_signed_files', params: { plugin: 'camera' }, sentence: 'the signed package for "camera" lists no files, so its signature covers nothing that would be installed' },
  { id: 'unreadable_package', params: { plugin: 'camera', problem: 'bad gzip' }, sentence: 'the package for "camera" could not be read (bad gzip), so it was not installed' },
  { id: 'hidden_root', params: { plugin: 'camera' }, sentence: 'the package for "camera" runs something as root, which its listing says it does not, so it was not installed' },
  { id: 'untrusted_signature', params: { plugin: 'camera' }, sentence: 'the signature on the package for "camera" does not check out against any key this app trusts, so it was not installed' },
  { id: 'dependency_unnamed', params: {}, sentence: 'not installed because a plugin it needs was not installed either' },
  { id: 'adapter_no_version', params: { adapter: 'u1' }, sentence: 'the adapter "u1" names no version, so it was not loaded' },
  { id: 'adapter_unreadable_archive', params: { adapter: 'u1' }, sentence: 'the adapter "u1" is not a readable .b3 archive, so it was not loaded' },
  { id: 'adapter_file_too_large', params: { adapter: 'u1', file: 'manifest.json' }, sentence: 'the adapter "u1" carries a manifest.json too large to be one, so it was not loaded' },
  { id: 'adapter_no_signed_manifest', params: { adapter: 'u1' }, sentence: 'the adapter "u1" carries no signed manifest, so it was not loaded' },
  { id: 'adapter_not_org_signed', params: { adapter: 'u1' }, sentence: 'the adapter "u1" is not signed by the Bespok3d key, so it was not loaded' },
  { id: 'adapter_unreadable_manifest', params: { adapter: 'u1' }, sentence: 'the adapter "u1" has an unreadable manifest, so it was not loaded' },
  { id: 'adapter_other_adapter', params: { adapter: 'u1', other: 'k1' }, sentence: 'the adapter "u1" package contains "k1" instead, so it was not loaded' },
  { id: 'adapter_other_version', params: { adapter: 'u1', version: '0.1.0', chosen: '0.2.0' }, sentence: 'the adapter "u1" package is version 0.1.0, not the chosen 0.2.0, so it was not loaded' },
  { id: 'adapter_unlisted_file', params: { adapter: 'u1', file: 'extra.js' }, sentence: 'the adapter "u1" carries extra.js, which its signed files list does not name, so it was not loaded' },
  { id: 'adapter_file_mismatch', params: { adapter: 'u1', file: 'client.js' }, sentence: 'the adapter "u1" file client.js does not match its signed sha256, so it was not loaded' },
  { id: 'adapter_no_client', params: { adapter: 'u1' }, sentence: 'the adapter "u1" names no client bundle in its files, so it was not loaded' },
  { id: 'adapter_no_title', params: { adapter: 'u1' }, sentence: 'the adapter "u1" carries no title or fingerprint, so it was not loaded' },
  { id: 'adapter_not_an_adapter', params: { adapter: 'u1' }, sentence: 'the adapter "u1" package is not an adapter, so it was not loaded' },
  { id: 'adapter_unreadable_sdk', params: { adapter: 'u1' }, sentence: 'the adapter "u1" has no readable adapter SDK version, so it was not loaded' },
  { id: 'adapter_unsupported_sdk', params: { adapter: 'u1', sdk: '2' }, sentence: 'the adapter "u1" needs adapter SDK 2, which this app cannot serve, so it was not loaded' },
  { id: 'adapter_unreadable_discovery', params: { adapter: 'u1' }, sentence: 'the adapter "u1" has an unreadable discovery list, so it was not loaded' },
  { id: 'adapter_no_description', params: { adapter: 'u1' }, sentence: 'the adapter "u1" carries no readable adapter description, so it was not loaded' },
  { id: 'adapter_unserved_step', params: { adapter: 'u1', step: 'wipe-printer' }, sentence: 'the adapter "u1" names a step wipe-printer its client does not serve, so it was not loaded' },
]

describe('the app refusal sentences', () => {
  it('have a sample for every refusal', () => {
    expect(SAMPLES.map((sample) => sample.id).sort()).toEqual(Object.keys(APP_REFUSALS).sort())
  })

  it.each(SAMPLES)('write $id word for word as before', ({ id, params, sentence }) => {
    expect(appRefusalText(id, params)).toBe(sentence)
  })

  it.each(SAMPLES)('read $id back with its values', ({ id, params, sentence }) => {
    expect(appRefusalOf(sentence)).toEqual({ id, params })
  })

  it('keep a value that reads like a placeholder as it is', () => {
    const sentence = appRefusalText('other_plugin', { plugin: '{other}', other: 'rfid' })

    expect(sentence).toBe('the package served for "{other}" contains plugin "rfid" instead, so it was not installed')
    expect(appRefusalOf(sentence)).toEqual({ id: 'other_plugin', params: { plugin: '{other}', other: 'rfid' } })
  })

  it('find nothing in a sentence the app did not write', () => {
    expect(appRefusalOf('connect ETIMEDOUT 192.168.1.5:22')).toBeNull()
  })
})
