// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { compareReleases } from '@bespok3d/contract'
import type { NeedsNewerApp } from '../../../../../main/registry/model'

// What the store can offer for items this app is too old for: start the updater, wait on it, point at
// the version it found, or send the user to the website when the updater cannot help.
export type NewerAppOffer = { kind: 'update' } | { kind: 'checking' } | { kind: 'found'; version: string } | { kind: 'website' }

type OfferSetter = Dispatch<SetStateAction<NewerAppOffer>>

function lowestNeededAppVersion(items: NeedsNewerApp[]): string | null {
  const floors = items.map((item) => item.minAppVersion).sort(compareReleases)

  return floors[0] ?? null
}

// A found version below every held-back item's floor unlocks none of them, so the website is the way on.
function offerForFoundVersion(version: string, lowestNeeded: string | null): NewerAppOffer {
  if (lowestNeeded && compareReleases(version, lowestNeeded) < 0) return { kind: 'website' }

  return { kind: 'found', version }
}

// The launch check and the background poll send the same answers. Only the check the user started
// here may move the offer, or the line would change under the user with no click and never come back.
function settleIfChecking(answer: NewerAppOffer) {
  return function settle(current: NewerAppOffer): NewerAppOffer {
    return current.kind === 'checking' ? answer : current
  }
}

// Only the check's answer is followed here. useAppUpdate also takes the one-time "update applied" note
// and raises desktop notifications, so a second copy of it in the store would steal or repeat those.
function followCheckAnswer(setOffer: OfferSetter, lowestNeeded: string | null) {
  return function follow(): () => void {
    const stopAvailable = window.b3d.appUpdate.onUpdateAvailable((payload) => setOffer(settleIfChecking(offerForFoundVersion(payload.version, lowestNeeded))))
    const stopUpToDate = window.b3d.appUpdate.onUpToDate(() => setOffer(settleIfChecking({ kind: 'website' })))
    const stopError = window.b3d.appUpdate.onUpdateError(() => setOffer(settleIfChecking({ kind: 'website' })))

    return () => {
      stopAvailable()
      stopUpToDate()
      stopError()
    }
  }
}

export function useNewerAppOffer(items: NeedsNewerApp[]) {
  const [offer, setOffer] = useState<NewerAppOffer>({ kind: 'update' })
  const lowestNeeded = lowestNeededAppVersion(items)

  useEffect(followCheckAnswer(setOffer, lowestNeeded), [lowestNeeded])

  function startUpdate(): void {
    setOffer({ kind: 'checking' })
    void window.b3d.appUpdate.checkNow()
  }
  function openWebsite(): void {
    void window.b3d.appUpdate.openWebsite()
  }

  return { offer, startUpdate, openWebsite }
}
