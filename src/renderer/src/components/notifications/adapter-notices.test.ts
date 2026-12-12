// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { makeAdapterInfo } from '../../test/fixtures'
import { adapterNoticeItems } from './adapter-notices'

const PULL_REASON = '1.3.0 could stop a print'

function heldU1(offer: AdapterInfo['offer']): AdapterInfo {
  return makeAdapterInfo({ id: 'snapmaker-u1', title: 'Snapmaker U1', version: '1.2.0', offer })
}

describe('adapterNoticeItems', () => {
  it('gives no notice for an adapter the list offers nothing for', () => {
    expect(adapterNoticeItems([heldU1(undefined)])).toEqual([])
  })

  it('offers an update the user presses, naming both versions', () => {
    const [notice] = adapterNoticeItems([heldU1({ kind: 'update', version: '1.3.0' })])

    expect(notice).toMatchObject({
      id: 'adapter-offer:snapmaker-u1:update:1.3.0',
      bodyKey: 'notif.adapter_update.body',
      params: { name: 'Snapmaker U1', installed: '1.2.0', version: '1.3.0' },
      action: { kind: 'apply-adapter-offer', adapterId: 'snapmaker-u1', labelKey: 'notif.adapter_update.action' },
      persistent: true,
    })
  })

  it('offers a rollback with the reason in bold when the held version was pulled', () => {
    const [notice] = adapterNoticeItems([heldU1({ kind: 'rollback', version: '1.1.0', pulledReason: PULL_REASON })])

    expect(notice).toMatchObject({
      id: 'adapter-offer:snapmaker-u1:rollback:1.1.0',
      bodyKey: 'notif.adapter_rollback.reason_body',
      params: { reason: PULL_REASON, version: '1.1.0' },
      boldParam: 'reason',
      action: { labelKey: 'notif.adapter_rollback.action' },
    })
  })

  it('offers a rollback without a reason when the list gave none', () => {
    const [notice] = adapterNoticeItems([heldU1({ kind: 'rollback', version: '1.1.0' })])

    expect(notice.bodyKey).toBe('notif.adapter_rollback.body')
    expect(notice.boldParam).toBeUndefined()
  })

  it('tells of a pulled adapter with no button, since there is nothing to move to', () => {
    const [notice] = adapterNoticeItems([heldU1({ kind: 'pulled', pulledReason: PULL_REASON })])

    expect(notice).toMatchObject({ id: 'adapter-offer:snapmaker-u1:pulled:1.2.0', bodyKey: 'notif.adapter_pulled.reason_body', persistent: true })
    expect(notice.action).toBeUndefined()
    expect(notice.params).not.toHaveProperty('version')
  })

  it('names the pull of the held copy when an update replaces it', () => {
    const [notice] = adapterNoticeItems([heldU1({ kind: 'update', version: '1.3.0', pulledReason: PULL_REASON })])

    expect(notice.bodyKey).toBe('notif.adapter_update.pulled_body')
  })
})

describe('adapterNoticeItems: the pull reason', () => {
  it('drops the closing period, which the notice text adds itself', () => {
    const [notice] = adapterNoticeItems([heldU1({ kind: 'pulled', pulledReason: `${PULL_REASON}. ` })])

    expect(notice.params?.reason).toBe(PULL_REASON)
  })
})

describe('adapterNoticeItems: a pull of the held copy under an update', () => {
  it('is a new warning, not the update notice the user already read', () => {
    const [plain] = adapterNoticeItems([heldU1({ kind: 'update', version: '1.3.0' })])
    const [pulled] = adapterNoticeItems([heldU1({ kind: 'update', version: '1.3.0', pulledReason: PULL_REASON })])

    expect(pulled.id).not.toBe(plain.id)
    expect(pulled.severity).toBe('warn')
  })
})

describe('adapterNoticeItems: a failed press', () => {
  it('adds an error notice next to the offer, named by when it failed', () => {
    const notices = adapterNoticeItems([heldU1({ kind: 'update', version: '1.3.0' })], { 'snapmaker-u1': 1700 })

    expect(notices.map((notice) => notice.id)).toEqual(['adapter-offer:snapmaker-u1:update:1.3.0', 'adapter-apply-failed:snapmaker-u1:1700'])
    expect(notices[1]).toMatchObject({ severity: 'error', params: { name: 'Snapmaker U1', installed: '1.2.0' }, happenedAt: 1700 })
  })
})
