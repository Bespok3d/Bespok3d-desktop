// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import { UploadBar } from '../../../upload'
import type { LiveStepLine } from '../../../../utils/live-step'
import { InstallLogShell } from './shell'
import { InstallLogView } from './view'
import { PhaseIcon } from './phase-icon'

function LiveStepSpinner() {
  return <div className="au-spinner install-step-spinner" />
}

function LiveStepIcon({ step, newest }: { step: LiveStepLine; newest: boolean }) {
  if (!step.failed && newest) return <LiveStepSpinner />

  return <PhaseIcon ok={!step.failed} />
}

// The live step trail while an install is running. Each line shows whether its step passed or failed;
// the newest one spins while it runs. A failed step keeps its failure mark even as the newest line and
// gets a spinner row of its own below it: the printer is still working (rolling back), and a spinner
// on the failed line would hide that it failed. The daemon streams these over the install-progress feed.
function LiveSteps({ steps }: { steps: LiveStepLine[] }) {
  const { t } = useI18n()
  const newestFailed = steps.at(-1)?.failed === true

  return (
    <div className="log-body live-steps">
      {steps.length === 0 && <div className="install-live-hint">{t('install.live.starting')}</div>}
      {steps.map((step, idx) => (
        <div key={idx} className="install-live-step">
          <LiveStepIcon step={step} newest={idx === steps.length - 1} />
          <span>{step.text}</span>
        </div>
      ))}
      {newestFailed && <div className="install-live-step"><LiveStepSpinner /></div>}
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
