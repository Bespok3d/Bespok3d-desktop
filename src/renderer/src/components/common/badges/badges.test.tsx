// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { I18nProvider } from '../../../i18n/context'
import { realI18nValue } from '../../../test/harness'
import { TrustPill } from './TrustPill'
import { StatusPill } from './StatusPill'
import { ChannelPill } from './ChannelPill'
import { ChannelMark } from './ChannelMark'
import { LocalBadge } from './LocalBadge'

function renderPill(node: React.ReactNode) {
  return render(<I18nProvider value={realI18nValue()}>{node}</I18nProvider>)
}

describe('TrustPill', () => {
  it('renders the short trust label as a neutral pill with a shield icon', () => {
    const { container } = renderPill(<TrustPill trust="project" icon />)
    const pill = container.querySelector('span.trust-pill')
    expect(pill).not.toBeNull()
    expect(pill).toHaveAttribute('data-trust', 'project')
    expect(pill?.textContent).toContain('Project')
    expect(container.querySelector('svg')).not.toBeNull()
  })

  it('carries no channel tone and no tier colour class, so trust never reads as a channel', () => {
    const { container } = renderPill(<TrustPill trust="manufacturer" icon />)
    const pill = container.querySelector('span.trust-pill')
    expect(pill).not.toHaveAttribute('data-tone')
    expect(pill?.className).toBe('trust-pill')
  })

  it('renders the full label when full is set and no icon by default', () => {
    const { container } = renderPill(<TrustPill trust="project" full />)
    expect(container.querySelector('span.trust-pill')?.textContent).toContain('Bespok3d project')
    expect(container.querySelector('svg')).toBeNull()
  })

  it('uses the question-mark shield for an unknown publisher and honors title', () => {
    const { container } = renderPill(<TrustPill trust="any" icon title="any" />)
    expect(container.querySelector('span.trust-pill')).toHaveAttribute('data-trust', 'any')
    expect(container.querySelector('span.trust-pill')).toHaveAttribute('title', 'any')
  })
})

describe('StatusPill', () => {
  it('renders the status-pill class and the localized status label', () => {
    const { container } = renderPill(<StatusPill status="installed" />)
    const pill = container.querySelector('span.status-pill')
    expect(pill).toHaveAttribute('data-tone', 'ok')
    expect(pill?.querySelector('.status-dot')).not.toBeNull()
    expect(pill?.textContent).toBe('Installed')
  })
})

describe('ChannelPill', () => {
  it('renders a toned channel pill with the channel letter and the localized channel label', () => {
    const { container } = renderPill(<ChannelPill channel="experiment" />)
    const pill = container.querySelector('span.chan-pill')
    expect(pill).toHaveClass('compact')
    expect(pill).toHaveAttribute('data-tone', 'experiment')
    expect(pill?.querySelector('.chan-pill-letter')?.textContent).toBe('E')
    expect(pill?.querySelector('.chan-pill-name')?.textContent).toBe('Experiment')
    expect(pill).not.toHaveClass('installed-chan')
  })

  it('marks the installed channel and applies the title', () => {
    const { container } = renderPill(<ChannelPill channel="rc" installed title="on the printer" />)
    const pill = container.querySelector('span.chan-pill')
    expect(pill).toHaveClass('installed-chan')
    expect(pill).toHaveAttribute('title', 'on the printer')
  })
})

describe('ChannelMark', () => {
  it('shows the channel letter in the channel tone and names the channel for screen readers', () => {
    const { container } = renderPill(<ChannelMark channel="rc" size="sm" />)
    const mark = container.querySelector('span.chan-mark')
    expect(mark).toHaveAttribute('data-tone', 'rc')
    expect(mark).toHaveAttribute('data-size', 'sm')
    expect(mark).toHaveAttribute('aria-label', 'RC')
    expect(mark?.textContent).toBe('R')
  })

  it('defaults to the medium size', () => {
    const { container } = renderPill(<ChannelMark channel="stable" />)
    expect(container.querySelector('span.chan-mark')).toHaveAttribute('data-size', 'md')
  })
})

describe('LocalBadge', () => {
  it('shows the .b3 file mark and the local label', () => {
    const { container } = renderPill(<LocalBadge />)
    const badge = container.querySelector('span.local-badge')
    expect(badge?.querySelector('svg.b3-mark')).not.toBeNull()
    expect(badge?.textContent).toContain('Local')
  })
})
