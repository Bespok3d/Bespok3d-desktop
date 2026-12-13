// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { UploadBar } from '../../../upload'
import type { LiveStepLine } from '../../../../utils/live-step'
import { InstallLogShell } from './shell'
import { InstallLogView } from './view'
import { Spinner } from '../../../common/feedback/Spinner'
import { IconCheck, IconClose } from '../../../../design-system/icons'

function LiveStepMark({ step, newest }: { step: LiveStepLine; newest: boolean }) {
  if (!step.failed && newest) return <Spinner />

  return step.failed ? <IconClose size={12} /> : <IconCheck size={12} />
}

// The live step trail while an install is running, in the install log's own markup. Each line shows
// whether its step passed or failed; the newest one spins while it runs. A failed step keeps its
// failure mark even as the newest line and gets a spinner row of its own below it: the printer is
// still working (rolling back), and a spinner on the failed line would hide that it failed.
function LiveSteps({ steps }: { steps: LiveStepLine[] }) {
  const { t } = useI18n()
  const newestFailed = steps.at(-1)?.failed === true

  return (
    <div className="install-log">
      {steps.length === 0 && <p className="ink-3 small">{t('install.live.starting')}</p>}
      <ul className="log-items">
        {steps.map((step, position) => (
          <li key={position} className="log-item" data-ok={!step.failed}>
            <LiveStepMark step={step} newest={position === steps.length - 1} />
            <span>{step.text}</span>
          </li>
        ))}
        {newestFailed && <li className="log-item"><Spinner /></li>}
      </ul>
    </div>
  )
}

function runModalTitle(t: ReturnType<typeof useI18n>['t'], working: boolean, failed: boolean): string {
  if (working) return t('install.live.title')

  return failed ? t('install.run.failed') : t('install.run.done')
}

// The install run modal: live phases while installing, then the structured result log. It stays open
// until the user dismisses it, so the report does not vanish the instant the install finishes. A hard
// error (the install POST itself rejected) is owned by InstallErrorModal, not here.
export function InstallRunModal({ phase, steps, log, pluginName, printerId, onClose }: {
  phase: 'idle' | 'working' | 'error'
  steps: LiveStepLine[]; log: InstallLog | null; pluginName: string; printerId?: string; onClose: () => void
}) {
  const { t } = useI18n()
  const working = phase === 'working'

  return (
    <InstallLogShell title={runModalTitle(t, working, log?.ok === false)} pluginName={pluginName} onClose={onClose}>
      {working && <UploadBar printerId={printerId} />}
      {working ? <LiveSteps steps={steps} /> : log && <InstallLogView log={log} />}
      {!working && (
        <div className="install-run-foot">
          <Button variant="primary" onClick={onClose}>{t('install.run.dismiss')}</Button>
        </div>
      )}
    </InstallLogShell>
  )
}
