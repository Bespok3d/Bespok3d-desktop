// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import { setup } from '../../../test/harness'
import { makePlugin, makeIndexEntry, makePrinter, makeSource } from '../../../test/fixtures'
import { PluginPanel } from '.'

function renderWrapperPanel(installedVersion: string, packageTrust?: 'project' | 'community' | 'unknown') {
  return setup(
    <PluginPanel
      plugin={makePlugin({ id: 'fluidd', title: 'Fluidd', version: '0.1.4', swVersion: '1.37.2' })}
      printer={makePrinter({ installedPackageTrust: packageTrust ? { fluidd: packageTrust } : undefined })}
      installed hasUpdate={false} printerId="printer-1" installedVersion={installedVersion}
      allInstalledIds={['fluidd']} onClose={vi.fn()} onOperationDone={vi.fn()}
    />,
    { withCatalog: true, catalog: [makeIndexEntry({ name: 'fluidd', version: '0.1.4' })] },
  )
}

function headSubText() {
  return document.querySelector('.panel-head-meta .mono')?.textContent ?? ''
}

describe('PanelHead version line for a plugin that wraps an upstream project', () => {
  it('leads with the packaged upstream version when the installed build matches the catalog entry', () => {
    renderWrapperPanel('0.1.4')
    const sub = headSubText()
    expect(sub).toContain('v1.37.2')
    expect(sub).toContain('(plugin v0.1.4)')
  })

  it('shows the plain plugin version for a drifted install the catalog no longer describes', () => {
    renderWrapperPanel('0.1.3')
    const sub = headSubText()
    expect(sub).toContain('v0.1.3')
    expect(sub).not.toContain('1.37.2')
  })
})

describe('catalog and historical package trust are presented separately', () => {
  it('labels a verified package signature as historical install evidence', () => {
    renderWrapperPanel('0.1.4', 'project')
    expect(document.querySelector('.panel-head')?.textContent).toContain('Package signed by Bespok3d at install')
    expect(document.querySelector('.panel-head')?.textContent).not.toContain('current printer bytes')
    expect(document.querySelector('.panel-head [title*="Historical package signature"]')).toBeInTheDocument()
  })

  it('keeps an unsigned package distinct from a missing package-trust record', () => {
    renderWrapperPanel('0.1.4', 'unknown')
    expect(document.querySelector('.panel-head')?.textContent).toContain('Package was unsigned at install')
  })

  it('names a missing historical package-trust record without inferring catalog trust', () => {
    renderWrapperPanel('0.1.4')
    expect(document.querySelector('.panel-head')?.textContent).toContain('No package signature record')
    expect(document.querySelector('.panel-head')?.textContent).toContain('Bespok3d project')
  })
})

// The point of the whole feature, seen from the page: a publisher releases and the store says so,
// with no list republished anywhere. The listed version is what shows until the repo answers, so an
// unreachable repo and a repo with nothing newer both leave the page exactly as the list left it.
function renderBrowsedPanel(freshestVersion: string | null) {
  return setup(
    <PluginPanel
      plugin={makePlugin({ id: 'fluidd', title: 'Fluidd', version: '0.1.4', swVersion: '1.37.2' })}
      installed={false} hasUpdate={false} printerId="printer-1"
      allInstalledIds={[]} onClose={vi.fn()} onOperationDone={vi.fn()}
    />,
    {
      withCatalog: true,
      catalog: [makeIndexEntry({ name: 'fluidd', version: '0.1.4' })],
      b3d: { registry: { freshestVersion: () => Promise.resolve(freshestVersion) } },
    },
  )
}

describe('PanelHead version line while browsing a plugin whose repo has released since its list', () => {
  it('shows the version the repo released, not the one the list carries', async () => {
    renderBrowsedPanel('0.2.0')

    await waitFor(() => expect(headSubText()).toContain('v0.2.0'))
    expect(headSubText()).not.toContain('v0.1.4')
  })

  it('drops the packaged upstream version, which describes the listed build and not the newer one', async () => {
    renderBrowsedPanel('0.2.0')

    await waitFor(() => expect(headSubText()).toContain('v0.2.0'))
    expect(headSubText()).not.toContain('1.37.2')
  })

  it('keeps the listed version when the repo has nothing newer or cannot be asked', async () => {
    renderBrowsedPanel(null)

    await waitFor(() => expect(headSubText()).toContain('v1.37.2'))
    expect(headSubText()).toContain('(plugin v0.1.4)')
  })
})

function renderRootPanel(declaresRoot: boolean | undefined) {
  return setup(
    <PluginPanel
      plugin={makePlugin({ id: 'remote-agent', title: 'Remote agent', sources: [makeSource({ declaresRoot })] })}
      installed={false} hasUpdate={false} printerId="printer-1"
      allInstalledIds={[]} onClose={vi.fn()} onOperationDone={vi.fn()}
    />,
    { withCatalog: true, catalog: [makeIndexEntry({ name: 'remote-agent' })] },
  )
}

describe('a plugin whose service runs as root', () => {
  it('names root as a permission before install', () => {
    renderRootPanel(true)
    expect(document.querySelector('.panel-head-meta')?.textContent).toContain('Runs as root')
    expect(document.querySelector('.panel-head-meta')?.textContent).not.toContain('May run as root')
    expect(document.querySelector('.panel-head-meta [title*="full control of the printer"]')).toBeInTheDocument()
  })

  it('shows no root chip for a plugin that does not run as root', () => {
    renderRootPanel(false)
    expect(document.querySelector('.panel-head-meta')?.textContent).not.toContain('Runs as root')
    expect(document.querySelector('.panel-head-meta')?.textContent).not.toContain('May run as root')
  })

  it('does not read as safe when the list does not say', () => {
    renderRootPanel(undefined)
    expect(document.querySelector('.panel-head-meta')?.textContent).toContain('May run as root')
    expect(document.querySelector('.panel-head-meta [title*="may have full control of the printer"]')).toBeInTheDocument()
  })
})

describe('the root chip of an installed plugin', () => {
  it('belongs to the installed version, not to a newer version the list offers', () => {
    const rootNewer = makeSource({ version: '2.0.0', channel: 'testing', declaresRoot: true })
    const confinedInstalled = makeSource({ version: '1.0.0', declaresRoot: false })
    setup(
      <PluginPanel
        plugin={makePlugin({ id: 'remote-agent', title: 'Remote agent', sources: [rootNewer, confinedInstalled] })}
        installed hasUpdate={false} printerId="printer-1" installedVersion="1.0.0" installedSource={confinedInstalled.registryUrl}
        allInstalledIds={['remote-agent']} onClose={vi.fn()} onOperationDone={vi.fn()}
      />,
      { withCatalog: true, catalog: [makeIndexEntry({ name: 'remote-agent' })] },
    )

    expect(document.querySelector('.panel-head-meta')?.textContent).not.toContain('Runs as root')
    expect(document.querySelector('.panel-head-meta')?.textContent).not.toContain('May run as root')
  })
})
