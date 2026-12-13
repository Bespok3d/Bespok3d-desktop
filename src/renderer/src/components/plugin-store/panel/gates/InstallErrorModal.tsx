// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useI18n } from '../../../../i18n/context'
import { Button } from '../../../common/Button'
import type { Plugin, Printer } from '../../../../data/types'
import { buildBugReport, repoIssueUrl } from '../../safety/bug-report'
import { useBugReport } from '../../safety/useBugReport'
import { Modal } from '../../../common/overlay/Modal'
import { Disclosure } from '../../../common/content/Disclosure'
import { IconAlert, IconRefresh } from '../../../../design-system/icons'
import { isPackageRefusal, isPlacementRefusal, placementReason, refusalReason } from './refusal'
import { isMalformedPackage, malformedPackageDetail, type MalformedPackageDetail } from './malformed'
import { missingSettings } from '../../../../../../main/store/missing-setting'
import { knownFailureText } from '../../../../utils/knownFailures'
import { appRefusalInUserWords } from '../../../../utils/app-refusals'
import { codedRefusalText, refusalMessage, refusalText } from '../../../../utils/refusal-text'
import { settingLabels } from '../../../../data/plugin-config'
import { useCatalog } from '../../../../data/catalog'
import { withoutDependencyMarker } from '../../../../../../main/store/dependency-failed'
import { failedPlugin } from './failed-plugin'

// Shown when an install OR uninstall fails, replacing the terse footer line. Progressive disclosure for
// the 3 user tiers: a plain headline + reassurance + retry for the novice; the plain guidance for the
// intermediate; the raw error + a ready-to-share report for the expert. The raw daemon message is kept
// behind the Technical-details expander so it is never the primary, unexplained surface. The verb is the
// op that actually failed (`kind`), so a failed removal never reads "Could not install".
//
// Two failures are not generic and get their own copy. A package REFUSAL (failed a security check) puts
// its already-user-facing reason as the primary guidance with no expander. A MALFORMED package (the
// daemon's integrity 409: the .b3 carried files its signed manifest does not vouch for) is a packaging
// defect, not a printer fault and not retry-able, so it says so, lists the offending files behind the
// toggle, and offers no Retry. A MISSING SETTING (the printer needs a value the install did not carry)
// is not a plugin defect at all: it names the settings to fill in, and offers no Retry, since the
// same values would be refused again. A PLACEMENT refusal (the printer will not take the package as it
// stands) shows the daemon's sentence as the guidance and offers no Retry: the same package is refused
// the same way every time. A printer refusal comes as a code: the guidance is its sentence in the user's
// language, and the technical details and the report keep the printer's English sentence.
type Translate = ReturnType<typeof useI18n>['t']

export type InstallErrorKind = 'generic' | 'refused' | 'malformed' | 'missing_setting' | 'placement'

interface ErrorCopy {
  kind: InstallErrorKind
  title: string
  subtitle: string
  guidance: string
  tech?: string
  showRetry: boolean
}

const MALFORMED_REASON_TOKENS = ['undeclared_member', 'escaping_member', 'checksum_mismatch', 'missing_member', 'escaping_plugin_id']

function reasonKey(reason: string): string {
  return MALFORMED_REASON_TOKENS.includes(reason) ? `install_malformed.reason.${reason}` : 'install_malformed.reason.unknown'
}

function malformedTech(t: Translate, detail: MalformedPackageDetail): string {
  const heading = t(reasonKey(detail.reason))
  if (detail.paths.length === 0) return heading

  return `${heading}\n${detail.paths.join('\n')}`
}

function malformedCopy(t: Translate, plugin: Plugin, detail: MalformedPackageDetail): ErrorCopy {
  return {
    kind: 'malformed',
    title: t('install_malformed.title', { name: plugin.title }),
    subtitle: t('install_malformed.subtitle'),
    guidance: t('install_malformed.guidance'),
    tech: malformedTech(t, detail),
    showRetry: false,
  }
}

function missingSettingCopy(t: Translate, plugin: Plugin, settingNames: readonly string[]): ErrorCopy {
  const settings = settingLabels(plugin.config, settingNames)

  return {
    kind: 'missing_setting',
    title: t('install_missing_setting.title', { name: plugin.title }),
    subtitle: t('install_missing_setting.subtitle'),
    guidance: t('install_missing_setting.guidance', { settings }),
    showRetry: false,
  }
}

function refusedCopy(t: Translate, plugin: Plugin, errorMsg: string): ErrorCopy {
  return {
    kind: 'refused',
    title: t('install_refused.title', { name: plugin.title }),
    subtitle: t('install_refused.subtitle'),
    guidance: appRefusalInUserWords(t, errorMsg) ?? refusalReason(errorMsg),
    showRetry: true,
  }
}

function placementCopy(t: Translate, plugin: Plugin, errorMsg: string): ErrorCopy {
  return {
    kind: 'placement',
    title: t('install_refused.title', { name: plugin.title }),
    subtitle: t('install_placement_refused.subtitle'),
    guidance: refusalText(t, placementReason(errorMsg)),
    showRetry: false,
  }
}

// A printer refusal or a failure the app knows (the printer did not answer, say) is told in its own
// words; any other keeps the generic advice, with the raw words behind the Technical-details toggle
// either way.
function failureGuidance(t: Translate, prefix: string, errorMsg: string): string {
  const refusal = codedRefusalText(t, errorMsg)
  if (refusal !== null) return refusal

  return knownFailureText(errorMsg, t) ?? t(`${prefix}.guidance`)
}

function genericCopy(t: Translate, plugin: Plugin, kind: 'install' | 'uninstall', errorMsg: string): ErrorCopy {
  const prefix = kind === 'uninstall' ? 'uninstall_error' : 'install_error'

  return {
    kind: 'generic',
    title: t(`${prefix}.title`, { name: plugin.title }),
    subtitle: t(`${prefix}.subtitle`),
    guidance: failureGuidance(t, prefix, errorMsg),
    tech: refusalMessage(errorMsg),
    showRetry: true,
  }
}

function errorCopy(t: Translate, plugin: Plugin, kind: 'install' | 'uninstall', errorMsg: string, malformed: MalformedPackageDetail | null): ErrorCopy {
  if (malformed) return malformedCopy(t, plugin, malformed)
  const missing = missingSettings(errorMsg)
  if (missing) return missingSettingCopy(t, plugin, missing)
  if (isPlacementRefusal(errorMsg)) return placementCopy(t, plugin, errorMsg)
  if (isPackageRefusal(errorMsg)) return refusedCopy(t, plugin, errorMsg)

  return genericCopy(t, plugin, kind, errorMsg)
}

// The shareable report shows the decoded fault for a malformed package or a missing setting (their raw
// messages are a JSON blob behind a prefix), the printer's English sentence for a coded refusal, and the
// raw daemon text for every other failure.
function reportDetail(errorMsg: string, malformed: MalformedPackageDetail | null): string {
  if (malformed) return `malformed package (${malformed.reason}):\n${malformed.paths.join('\n')}`
  const missing = missingSettings(errorMsg)
  if (missing) return `missing settings: ${missing.join(', ')}`

  return refusalMessage(errorMsg)
}

export function InstallErrorModal({ plugin: pickedPlugin, printer, kind, errorMsg, onRetry, onClose }: {
  plugin: Plugin; printer?: Printer | null; kind: 'install' | 'uninstall'; errorMsg: string; onRetry: () => void; onClose: () => void
}) {
  const { t } = useI18n()
  const { plugins } = useCatalog()
  const plugin = failedPlugin(pickedPlugin, plugins, errorMsg)
  const failure = withoutDependencyMarker(errorMsg)
  const malformed = isMalformedPackage(failure) ? malformedPackageDetail(failure) : null
  const copy = errorCopy(t, plugin, kind, failure, malformed)
  const report = buildBugReport({ plugin, printer, detail: reportDetail(failure, malformed), log: '' })
  const issueUrl = repoIssueUrl(plugin, `${plugin.id}: ${kind} failed`, report)
  const { copied, reportProblem } = useBugReport(report, issueUrl)
  function reportButtonLabel(): string {
    if (issueUrl) return t('install_error.report')

    return copied ? t('install_error.copied') : t('install_error.copy')
  }

  return (
    <Modal onClose={onClose} surfaceClassName="modal modal-sm">
      <div className="modal-head" data-kind={copy.kind}>
        <span className="modal-icon" data-tone="err"><IconAlert size={18} /></span>
        <h3 className="modal-title">{copy.title}</h3>
      </div>
      <div className="modal-scroll">
        <p>{copy.subtitle}</p>
        <p>{copy.guidance}</p>
        {copy.tech && (
          <Disclosure label={t('report.show_tech')}><pre className="log-output mono">{copy.tech}</pre></Disclosure>
        )}
      </div>
      <div className="modal-foot">
        <Button variant="ghost" onClick={onClose}>{t('btn.close')}</Button>
        <Button variant="outline" onClick={reportProblem}>{reportButtonLabel()}</Button>
        {copy.showRetry && (
          <Button variant="primary" onClick={onRetry}><IconRefresh size={14} />{t('btn.retry')}</Button>
        )}
      </div>
    </Modal>
  )
}
