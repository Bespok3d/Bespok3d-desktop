// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { InstallErrorModal } from './InstallErrorModal'
import { makePlugin } from '../../../../test/fixtures'
import { PACKAGE_REFUSED_PREFIX, PLACEMENT_REFUSED_PREFIX } from '../../../../../../main/store/package-refused'
import { malformedPackageMessage } from '../../../../../../main/store/malformed-package'
import { missingSettingMessage } from '../../../../../../main/store/missing-setting'
import '../../plugin-store.css'

export default { title: 'Store / Plugin detail / Install error' }

const plugin = makePlugin({ id: 'panda-breath', name: 'panda-breath', title: 'Panda Breath' })

function noop() {}

function wrap(message: string): string {
  return `Error invoking remote method 'store:install': Error: ${message}`
}

export function Generic() {
  return <InstallErrorModal plugin={plugin} kind="install" errorMsg="boom" onRetry={noop} onClose={noop} />
}

export function GenericRemove() {
  return <InstallErrorModal plugin={plugin} kind="uninstall" errorMsg="boom" onRetry={noop} onClose={noop} />
}

export function Refused() {
  return <InstallErrorModal plugin={plugin} kind="install" errorMsg={wrap(`${PACKAGE_REFUSED_PREFIX}the signature does not check out, so it was not installed`)} onRetry={noop} onClose={noop} />
}

export function Malformed() {
  return <InstallErrorModal plugin={plugin} kind="install" errorMsg={wrap(malformedPackageMessage('undeclared_member', ['files/a.pyc']))} onRetry={noop} onClose={noop} />
}

export function MissingSetting() {
  return <InstallErrorModal plugin={plugin} kind="install" errorMsg={wrap(missingSettingMessage(['PANDA_HOST']))} onRetry={noop} onClose={noop} />
}

export function Placement() {
  return <InstallErrorModal plugin={plugin} kind="install" errorMsg={wrap(`${PLACEMENT_REFUSED_PREFIX}The printer does not offer that.`)} onRetry={noop} onClose={noop} />
}
