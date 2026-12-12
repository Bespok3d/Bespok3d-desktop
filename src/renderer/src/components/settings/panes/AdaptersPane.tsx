// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react'
import cx from '../../../utils/cx'
import { Group } from '../../common/Group'
import { Explainer } from '../../common/content/Explainer'
import { JinniCaution } from '../JinniCaution'
import { IconChevron } from '../../../design-system/icons'
import { useI18n } from '../../../i18n/context'
import type { Printer } from '../../../data/types'
import { ADAPTER_CONTRACT_SECTIONS, type AdapterContractSection } from './adapter-contract-fields'
import './adapters.css'

interface AdapterCardProps {
  adapter: AdapterInfo
  jinniPrinter?: Printer
}

function AdapterJinni({ printer }: { printer?: Printer }) {
  const { t } = useI18n()
  if (!printer) {
    return (
      <div className="adapter-jinni-empty">
        {t('adapters.jinni_desc')}
      </div>
    )
  }
  const flags = printer.jinniCapabilities ?? []

  return (
    <>
      <div className="adapter-defaults">
        <div className="adapter-defaults-row">
          <span className="adapter-defaults-key">{t('adapters.jinni_version')}</span>
          <span className="adapter-defaults-val mono">{printer.jinniVersion}</span>
        </div>
        {flags.length > 0 && (
          <div className="adapter-defaults-row">
            <span className="adapter-defaults-key">{t('adapters.capabilities')}</span>
            <span className="adapter-defaults-val mono">{flags.join(', ')}</span>
          </div>
        )}
      </div>
      <JinniCaution extras={printer.jinniExtras ?? []} />
    </>
  )
}

function AdapterDefaultsTable({ defaults }: { defaults: AdapterInfo['defaults'] }) {
  const { t } = useI18n()

  return (
    <div className="adapter-defaults">
      <div className="adapter-defaults-row">
        <span className="adapter-defaults-key">{t('adapters.ssh_user')}</span>
        <span className="adapter-defaults-val mono">{defaults.sshUser}</span>
      </div>
      <div className="adapter-defaults-row">
        <span className="adapter-defaults-key">{t('adapters.port')}</span>
        <span className="adapter-defaults-val mono">{defaults.sshPort}</span>
      </div>
      <div className="adapter-defaults-row">
        <span className="adapter-defaults-key">{t('adapters.default_password')}</span>
        <span className="adapter-defaults-val mono">{defaults.sshPasswordHint}</span>
      </div>
      <div className="adapter-defaults-row">
        <span className="adapter-defaults-key">{t('adapters.runtime_user')}</span>
        <span className="adapter-defaults-val mono">{defaults.runtimeUser}</span>
      </div>
    </div>
  )
}

function AdapterCard({ adapter, jinniPrinter }: AdapterCardProps) {
  const { t } = useI18n()
  const [stepsOpen, setStepsOpen] = useState(false)
  const [envOpen, setEnvOpen] = useState(false)

  return (
    <div className="adapter-card">
      <div className="adapter-card-head">
        <div className="adapter-card-meta">
          <div className="adapter-card-title">{adapter.title}</div>
          <div className="adapter-card-sub">
            <span>{adapter.vendor}</span>
            <span className="adapter-sep">·</span>
            <span className="adapter-id">{adapter.id}</span>
            <span className="adapter-sep">·</span>
            <span className="u-hint">v{adapter.version}</span>
          </div>
        </div>
      </div>

      <div className="adapter-card-desc">{adapter.description}</div>

      <AdapterDefaultsTable defaults={adapter.defaults} />

      <AdapterJinni printer={jinniPrinter} />

      {adapter.envVars.length > 0 && (
        <>
          <button
            className="adapter-steps-toggle"
            onClick={() => setEnvOpen((isOpen) => !isOpen)}
          >
            <span>{t('adapters.paths_env', { count: adapter.envVars.length })}</span>
            <span className={cx('enroll-expand-icon', envOpen && 'open')}>
              <IconChevron size={11} />
            </span>
          </button>

          {envOpen && (
            <div className="adapter-env-table">
              {adapter.envVars.map((envVar) => (
                <div key={envVar.name} className="adapter-env-row">
                  <span className="adapter-env-name mono">{envVar.name}</span>
                  <span className="adapter-env-value mono">{envVar.value}</span>
                  <span className="adapter-env-desc">{envVar.description}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      <button
        className="adapter-steps-toggle"
        onClick={() => setStepsOpen((isOpen) => !isOpen)}
      >
        <span>{t('adapters.enroll_steps', { count: adapter.enrollSteps.length })}</span>
        <span className={cx('enroll-expand-icon', stepsOpen && 'open')}>
          <IconChevron size={11} />
        </span>
      </button>

      {stepsOpen && (
        <div className="adapter-steps">
          {adapter.enrollSteps.map((step, idx) => (
            <div key={step.id} className="adapter-step-row">
              <span className="adapter-step-num">{idx + 1}</span>
              <div className="adapter-step-content">
                <Explainer brief={step.label} detail={step.detail} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ContractSection({ section }: { section: AdapterContractSection }) {
  const { t } = useI18n()

  return (
    <>
      <h4 className="adapter-contract-section-title">{t(section.titleKey)}</h4>
      <div className="adapter-contract-table">
        <div className="adapter-contract-header">
          <span>{t('adapters.contract.col_field')}</span>
          <span>{t('adapters.contract.col_type')}</span>
          <span>{t('adapters.contract.col_description')}</span>
        </div>
        {section.fields.map((contractField) => (
          <div key={contractField.field} className="adapter-contract-row">
            <span className="adapter-contract-field">{contractField.field}</span>
            <span className="adapter-contract-type">{contractField.type}</span>
            <span className="adapter-contract-desc">{t(contractField.descriptionKey)}</span>
          </div>
        ))}
      </div>
    </>
  )
}

function InterfaceContract() {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)

  return (
    <div className="adapter-contract">
      <button className="adapter-steps-toggle" onClick={() => setOpen((isOpen) => !isOpen)}>
        <span>{t('adapters.contract.toggle')}</span>
        <span className={cx('enroll-expand-icon', open && 'open')}>
          <IconChevron size={11} />
        </span>
      </button>

      {open && (
        <div className="adapter-contract-body">
          <p className="adapter-contract-intro">{t('adapters.contract.intro')}</p>
          {ADAPTER_CONTRACT_SECTIONS.map((section) => (
            <ContractSection key={section.titleKey} section={section} />
          ))}
        </div>
      )}
    </div>
  )
}

export function AdaptersPane({ adapters, printers }: { adapters: AdapterInfo[]; printers: Printer[] }) {
  const { t } = useI18n()
  function jinniPrinterFor(adapterId: string): Printer | undefined {
    return printers.find((printer) => printer.adapter === adapterId && printer.status === 'managed' && Boolean(printer.jinniVersion))
  }

  return (
    <>
      <div className="set-pane-intro">
        {t('adapters.intro')}
      </div>

      <Group title={t('adapters.installed')}>
        {adapters.length === 0 && <div className="set-empty">{t('adapters.none')}</div>}
        {adapters.map((adapter) => (
          <AdapterCard key={adapter.id} adapter={adapter} jinniPrinter={jinniPrinterFor(adapter.id)} />
        ))}
      </Group>

      <Group title={t('adapters.dev_reference')}>
        <div className="adapter-contract-wrap">
          <InterfaceContract />
        </div>
      </Group>
    </>
  )
}
