// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The shape an adapter author writes against, as @bespok3d/contract/adapter-sdk defines it: the client
// served with serveAdapter(), the package manifest.json the app reads, and the step ids the app runs by
// name (main/adapters/step-ids.ts). Field names and types are code; descriptions are
// locale keys.

export interface AdapterContractField {
  field: string
  type: string
  descriptionKey: string
}

export interface AdapterContractSection {
  titleKey: string
  fields: AdapterContractField[]
}

const CLIENT_FIELDS: AdapterContractField[] = [
  { field: 'sdkVersion', type: 'number', descriptionKey: 'adapters.contract.client.sdk_version' },
  { field: 'steps', type: 'AdapterClientStep[]', descriptionKey: 'adapters.contract.client.steps' },
  { field: 'steps[].id', type: 'string', descriptionKey: 'adapters.contract.client.step_id' },
  { field: 'steps[].label', type: 'string', descriptionKey: 'adapters.contract.client.step_label' },
  { field: 'steps[].detail', type: 'string', descriptionKey: 'adapters.contract.client.step_detail' },
  { field: 'steps[].run', type: '(sdk, ctx) => Promise<AdapterStepPatch | void>', descriptionKey: 'adapters.contract.client.step_run' },
]

const MANIFEST_FIELDS: AdapterContractField[] = [
  { field: 'name, title, version', type: 'string', descriptionKey: 'adapters.contract.manifest.identity' },
  { field: 'kind', type: '"adapter"', descriptionKey: 'adapters.contract.manifest.kind' },
  { field: 'sdk_version', type: 'number', descriptionKey: 'adapters.contract.manifest.sdk_version' },
  { field: 'client', type: 'string', descriptionKey: 'adapters.contract.manifest.client' },
  { field: 'adapter.vendor', type: 'string', descriptionKey: 'adapters.contract.manifest.vendor' },
  { field: 'adapter.description', type: 'string', descriptionKey: 'adapters.contract.manifest.description' },
  { field: 'adapter.icon', type: 'string', descriptionKey: 'adapters.contract.manifest.icon' },
  { field: 'adapter.defaults', type: '{ ssh_user, ssh_port, ssh_password_hint, runtime_user }', descriptionKey: 'adapters.contract.manifest.defaults' },
  { field: 'adapter.env_vars', type: '{ name, value, description }[]', descriptionKey: 'adapters.contract.manifest.env_vars' },
  { field: 'adapter.jinni_package', type: 'string', descriptionKey: 'adapters.contract.manifest.jinni_package' },
  { field: 'adapter.jinni_version', type: 'string', descriptionKey: 'adapters.contract.manifest.jinni_version' },
  { field: 'adapter.restart_seconds', type: 'number', descriptionKey: 'adapters.contract.manifest.restart_seconds' },
  { field: 'adapter.workspace_root', type: 'string', descriptionKey: 'adapters.contract.manifest.workspace_root' },
  { field: 'adapter.daemon_log', type: 'string', descriptionKey: 'adapters.contract.manifest.daemon_log' },
  { field: 'adapter.steps', type: '{ id, label, detail }[]', descriptionKey: 'adapters.contract.manifest.steps' },
  { field: 'adapter.enroll_steps', type: 'string[]', descriptionKey: 'adapters.contract.manifest.enroll_steps' },
  { field: 'adapter.lifecycle', type: '{ deactivate, reactivate, remove, reboot }', descriptionKey: 'adapters.contract.manifest.lifecycle' },
]

export const STEP_ID_FIELDS: AdapterContractField[] = [
  { field: 'deploy-daemon', type: 'step', descriptionKey: 'adapters.contract.step.deploy_daemon' },
  { field: 'start-daemon', type: 'step', descriptionKey: 'adapters.contract.step.start_daemon' },
  { field: 'deploy-jinni', type: 'step', descriptionKey: 'adapters.contract.step.deploy_jinni' },
  { field: 'refresh-daemon-venv', type: 'step', descriptionKey: 'adapters.contract.step.refresh_daemon_venv' },
  { field: 'deploy-s99', type: 'step', descriptionKey: 'adapters.contract.step.deploy_s99' },
  { field: 'verify-enrolled', type: 'step', descriptionKey: 'adapters.contract.step.verify_enrolled' },
  { field: 'diagnose-daemon', type: 'step', descriptionKey: 'adapters.contract.step.diagnose_daemon' },
]

export const ADAPTER_CONTRACT_SECTIONS: AdapterContractSection[] = [
  { titleKey: 'adapters.contract.section.client', fields: CLIENT_FIELDS },
  { titleKey: 'adapters.contract.section.manifest', fields: MANIFEST_FIELDS },
  { titleKey: 'adapters.contract.section.step_ids', fields: STEP_ID_FIELDS },
]
