// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { codedRefusal } from '@bespok3d/contract'
import { makeT } from '../i18n'
import en from '../i18n/locales/en.json'
import { APP_STEP_KEYS } from '../../../main/store/live-steps'
import { KNOWN_PHASE_IDS, liveStepLine, liveStepText, phaseName } from './live-step'

const french = makeT('fr')
const englishTexts: Record<string, string> = en

describe('the live install step line', () => {
  it('says an app step in the user language, with its values filled in', () => {
    const step = { kind: 'app', key: 'installing_dependency', values: { dependency: 'rfid-ntag' } } as const

    expect(liveStepText(french, step)).toBe('Installation de la dépendance rfid-ntag…')
  })

  it('names a printer phase in the user language', () => {
    expect(liveStepText(french, { kind: 'phase', phaseId: 'symlinks', phaseLabel: 'Symlinks', ok: true })).toBe('Liens symboliques')
  })

  it('says a failed phase in the user language, with the printer output as it came', () => {
    const step = { kind: 'phase', phaseId: 'start', phaseLabel: 'Start commands', ok: false, output: 'klipper did not come back' } as const

    expect(liveStepText(french, step)).toBe('Commandes de démarrage : échec (klipper did not come back)')
  })

  it('says a printer refusal on a failed phase as its sentence in the user language, never as its code', () => {
    const refusal = codedRefusal('kernel_modules_unsupported', { script: 'S50usb' }, 'S50usb: kernel modules not supported on this printer')
    const step = { kind: 'phase', phaseId: 'kmodules', phaseLabel: 'Kernel modules', ok: false, output: refusal } as const

    expect(liveStepText(french, step)).toBe(french('progress.phase_failed_output', {
      phase: french('install.phase.kmodules'), output: french('refusal.kernel_modules_unsupported', { script: 'S50usb' }),
    }))
  })

  it('marks a failed printer phase as failed, and a passed phase or an app step as not', () => {
    const failedPhase = { kind: 'phase', phaseId: 'start', phaseLabel: 'Start commands', ok: false } as const

    expect(liveStepLine(french, failedPhase).failed).toBe(true)
    expect(liveStepLine(french, { ...failedPhase, ok: true }).failed).toBe(false)
    expect(liveStepLine(french, { kind: 'app', key: 'sending' }).failed).toBe(false)
  })
})

describe('the printer phase name', () => {
  it('names the update restart by its own id, never by the printer English label', () => {
    expect(phaseName(french, 'restart-installed', 'Restart the installed version')).toBe('Redémarrage de la version installée')
    expect(phaseName(french, 'restart', 'Restart the installed version')).toBe('Redémarrage des services')
  })

  it('names a phase this app does not know yet by the printer label', () => {
    expect(phaseName(french, 'firmware-flash', 'Flash firmware')).toBe('Flash firmware')
  })

  it('names a phase this app does not know by its id when the printer sent no label', () => {
    expect(phaseName(french, 'firmware-flash', '')).toBe('firmware-flash')
  })

  it('has an English text for every app step and every known phase', () => {
    const stepKeys = APP_STEP_KEYS.map((key) => `progress.${key}`)
    const phaseKeys = [...KNOWN_PHASE_IDS].map((phaseId) => `install.phase.${phaseId}`)

    expect([...stepKeys, ...phaseKeys, 'progress.phase_failed', 'progress.phase_failed_output'].filter((key) => !(key in englishTexts))).toEqual([])
  })
})
