// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The release channels, introduced once. It decides for itself whether to appear, so the app mounts
// it as one line. Every way out that is not Save (the backdrop and the escape key included) is a
// "Not now": the channels stay as they were and the question is not asked again.
import { useState } from 'react'
import type { ReleaseChannel } from '../../data/types'
import { useAsyncEffect } from '../common/hooks/useAsyncEffect'
import { anyModalOpen } from '../common/overlay/modal-stack'
import { useAnyModalOpen } from '../common/overlay/useAnyModalOpen'
import { disabledFrom, enabledFrom } from './channel-choice'
import { introDue } from './intro-due'
import { DEFAULT_PRIMARY_CHANNEL } from '../../data/channels'
import { ChannelsFirstRun } from './ChannelsFirstRun'

interface ChannelsIntroProps {
  printerCount: number
  usageQuestionSettled: boolean
}

type IntroStage = 'waiting' | 'shown' | 'closed'

export function ChannelsIntro({ printerCount, usageQuestionSettled }: ChannelsIntroProps) {
  const [stage, setStage] = useState<IntroStage>('waiting')
  const [shownSettings, setShownSettings] = useState<AppSettings | null>(null)
  const modalOpenAtRender = useAnyModalOpen()
  // The settings are read at the moment the intro is due, not at mount: the user may have changed the
  // channels in Settings meanwhile, and Save must not write back what they had before.
  useAsyncEffect(async function showOnceNothingElseIsInFront(stale) {
    // A modal mounted in this same commit claims its place after this render read the store, so the
    // store is asked again here; the value read at render only brings the effect back once it closes.
    if (stage !== 'waiting' || anyModalOpen()) return
    const current = await window.b3d.settings.get()
    // Another first-run screen may have opened while the settings were on their way.
    if (stale() || anyModalOpen()) return
    // Once seen it is never due again, so it stops reading the settings at every modal that closes.
    if (current.channelsIntroSeen) {
      setStage('closed')

      return
    }
    if (!introDue({ introSeen: current.channelsIntroSeen, printerCount, usageQuestionSettled })) return
    setShownSettings(current)
    setStage('shown')
  }, [stage, printerCount, usageQuestionSettled, modalOpenAtRender])

  function save(enabledChannels: ReleaseChannel[], defaultChannel: ReleaseChannel) {
    setStage('closed')
    void window.b3d.settings.set({ disabledChannels: disabledFrom(enabledChannels), primaryReleaseChannel: defaultChannel, channelsIntroSeen: true })
  }
  function dismiss() {
    setStage('closed')
    void window.b3d.settings.set({ channelsIntroSeen: true })
  }

  if (stage !== 'shown' || !shownSettings) return null

  return (
    <ChannelsFirstRun
      enabledChannels={enabledFrom(shownSettings.disabledChannels ?? [])}
      defaultChannel={shownSettings.primaryReleaseChannel ?? DEFAULT_PRIMARY_CHANNEL}
      onSave={save}
      onDismiss={dismiss}
    />
  )
}
