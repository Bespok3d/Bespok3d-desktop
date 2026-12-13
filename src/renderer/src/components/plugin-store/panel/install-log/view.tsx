// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { REFUSAL_PREFIX } from '@bespok3d/contract'
import type { TFunction } from '../../../../i18n'
import { appWrittenRefusalInUserWords } from '../../../../utils/app-refusals'
import { phaseName } from '../../../../utils/live-step'
import { IconAlert, IconCheck, IconClose } from '../../../../design-system/icons'
import { codedRefusalText, refusalText } from '../../../../utils/refusal-text'

// An output that IS a printer refusal, or a refusal the app wrote, reads in the user's language; any
// other output is the printer's log and is shown as it came, so no line of it is lost to a refusal it
// happens to quote.
function outputText(t: TFunction, output: string): string {
  if (output.startsWith(REFUSAL_PREFIX)) return refusalText(t, output)

  return appWrittenRefusalInUserWords(t, output) ?? output
}

function LogItem({ item }: { item: InstallLogItem }) {
  const { t } = useI18n()
  const hasOutput = item.output.trim().length > 0

  return (
    <li className="log-item" data-ok={item.ok}>
      <details open={!item.ok}>
        <summary>
          {item.ok ? <IconCheck size={12} /> : <IconClose size={12} />}
          {codedRefusalText(t, item.label) ?? item.label}
        </summary>
        {hasOutput && <pre className="log-output mono">{outputText(t, item.output)}</pre>}
      </details>
    </li>
  )
}

function LogPhase({ phase }: { phase: InstallLogPhase }) {
  const { t } = useI18n()

  return (
    <section className="log-phase" data-ok={phase.ok}>
      <h5 className="log-phase-title">
        {phase.ok ? <IconCheck size={14} /> : <IconAlert size={14} />}
        {phaseName(t, phase.id, phase.label)}
      </h5>
      <ul className="log-items">
        {phase.items.map((item, position) => <LogItem key={`${phase.id}:${position}`} item={item} />)}
      </ul>
    </section>
  )
}

// The phase list, shared by the post-install modal and the installed-plugin Log tab.
export function InstallLogView({ log }: { log: InstallLog }) {
  const { t } = useI18n()
  const when = new Date(log.timestamp).toLocaleString()

  return (
    <div className="install-log">
      <p className="ink-3 small">{t(log.ok ? 'panel.log.ok' : 'panel.log.failed', { when })}</p>
      {log.phases.map((phase) => <LogPhase key={phase.id} phase={phase} />)}
    </div>
  )
}
