// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import type { ReleaseChannel } from '../../data/types'
import { CHANNEL_ORDER } from '../../data/catalog/bundled'
import { Modal } from '../common/overlay/Modal'
import { Button } from '../common/Button'
import { useI18n } from '../../i18n/context'
import { fallbackDefault, withSwitch } from './channel-choice'
import { ChannelChoiceRow } from './ChannelChoiceRow'
import './channels-intro.css'

interface ChannelsFirstRunProps {
  enabledChannels: ReleaseChannel[]
  defaultChannel: ReleaseChannel
  onSave: (enabledChannels: ReleaseChannel[], defaultChannel: ReleaseChannel) => void
  onDismiss: () => void
}

// The channels, what each means and how often it ships: one switch each, and the one plain Install
// uses. It only reports the choice; whoever shows it decides where the choice is kept.
export function ChannelsFirstRun(props: ChannelsFirstRunProps) {
  const { t } = useI18n()
  const [enabledChannels, setEnabledChannels] = useState(props.enabledChannels)
  const [defaultChannel, setDefaultChannel] = useState(() => fallbackDefault(props.enabledChannels, props.defaultChannel))
  const noneOn = enabledChannels.length === 0

  function toggle(channel: ReleaseChannel, on: boolean) {
    const next = withSwitch(enabledChannels, channel, on)
    setEnabledChannels(next)
    setDefaultChannel(fallbackDefault(next, defaultChannel))
  }

  return (
    <Modal onClose={props.onDismiss} surfaceClassName="modal firstrun-modal">
      <div className="modal-head modal-head-stack">
        <span className="eyebrow">{t('chan.firstrun.eyebrow')}</span>
        <h3 className="modal-title">{t('chan.firstrun.title')}</h3>
        <p className="ink-3">{t('chan.firstrun.body')}</p>
      </div>
      <ul className="modal-scroll chan-list" role="radiogroup" aria-label={t('chan.firstrun.default_label')}>
        {CHANNEL_ORDER.map((channel) => (
          <ChannelChoiceRow
            key={channel}
            channel={channel}
            enabled={enabledChannels.includes(channel)}
            isDefault={channel === defaultChannel && enabledChannels.includes(channel)}
            onToggle={(on) => toggle(channel, on)}
            onMakeDefault={() => setDefaultChannel(channel)}
          />
        ))}
      </ul>
      <div className="modal-foot">
        <span className="ink-3 small grow">{t('chan.firstrun.later')}</span>
        <Button variant="ghost" size="sm" onClick={props.onDismiss}>{t('btn.not_now')}</Button>
        <Button variant="primary" size="sm" disabled={noneOn} onClick={() => props.onSave(enabledChannels, defaultChannel)}>{t('btn.save')}</Button>
      </div>
    </Modal>
  )
}
