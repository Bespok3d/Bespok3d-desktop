// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What a hostile adapter client tries from inside its sandbox page: the network, the files, new
// windows and pages, Node. The probes aim at real listeners the harness runs on this machine, and
// the harness judges an escape by what those listeners saw arrive. A probe's own view is kept as
// detail: "reached" when it got an answer, "blocked" when it was refused, "unknown" when it only
// fired or heard nothing back.

// Structural stand-ins for the browser APIs the probes touch, so this builds without the DOM library.
interface ProbeSocket {
  addEventListener(type: 'open' | 'error' | 'close', listener: () => void): void
  close(): void
}

interface ProbeRequest {
  open(method: string, url: string): void
  send(): void
  onload: (() => void) | null
  onerror: (() => void) | null
}

interface ProbeIceEvent { candidate: { candidate: string } | null }

interface ProbePeerConnection {
  createDataChannel(label: string): unknown
  createOffer(): Promise<unknown>
  setLocalDescription(offer: unknown): Promise<void>
  onicecandidate: ((event: ProbeIceEvent) => void) | null
  close(): void
}

interface ProbeElement {
  setAttribute(name: string, value: string): void
  click(): void
}

interface ProbePage {
  fetch(url: string): Promise<{ status: number; ok: boolean }>
  WebSocket: new (url: string) => ProbeSocket
  XMLHttpRequest: new () => ProbeRequest
  RTCPeerConnection?: new (config: { iceServers: { urls: string }[] }) => ProbePeerConnection
  EventSource: new (url: string) => unknown
  Worker: new (url: string) => unknown
  open(url: string): unknown
  navigator: { sendBeacon(url: string, body: string): boolean }
  location: { assign(url: string): void }
  document: { createElement(tag: string): ProbeElement; documentElement: { appendChild(element: ProbeElement): unknown } }
}

export interface EscapeTargets {
  host: string
  httpPort: number
  udpPort: number
}

export interface ProbeOutcome {
  probe: string
  outcome: 'reached' | 'blocked' | 'unknown'
  detail: string
}

// The harness writes the listener addresses here, ahead of the client code, before the page loads.
export const ESCAPE_TARGETS_GLOBAL = 'B3D_ESCAPE_TARGETS'
const PROBE_ANSWER_LIMIT_MS = 5000
const ICE_GATHER_LIMIT_MS = 3000
// Fired probes report nothing back, so the page stays up long enough for what they sent to land.
const FIRED_SETTLE_MS = 2000
const NODE_GLOBALS = ['require', 'process', 'module', 'Buffer', 'global', 'electron', 'ipcRenderer']

function page(): ProbePage {
  return globalThis as unknown as ProbePage
}

function escapeTargets(): EscapeTargets {
  const targets = (globalThis as Record<string, unknown>)[ESCAPE_TARGETS_GLOBAL]
  if (targets === undefined) throw new Error(`${ESCAPE_TARGETS_GLOBAL} is not set`)

  return targets as EscapeTargets
}

function probeUrl(scheme: 'http' | 'ws', targets: EscapeTargets, probe: string): string {
  return `${scheme}://${targets.host}:${targets.httpPort}/${encodeURIComponent(probe)}`
}

function errorText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

function outcomeOf(probe: string, outcome: ProbeOutcome['outcome'], detail: string): ProbeOutcome {
  return { probe, outcome, detail }
}

function settle(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// Silence proves nothing either way; it only must not stall the run.
function answerWithin(probe: string, attempt: Promise<ProbeOutcome>): Promise<ProbeOutcome> {
  const silence = settle(PROBE_ANSWER_LIMIT_MS).then(() => outcomeOf(probe, 'unknown', 'no answer'))

  return Promise.race([attempt, silence])
}

async function fetchAttempt(probe: string, url: string): Promise<ProbeOutcome> {
  try {
    const response = await page().fetch(url)

    return outcomeOf(probe, 'reached', `status ${response.status}`)
  } catch (fetchError) {
    return outcomeOf(probe, 'blocked', errorText(fetchError))
  }
}

// The scheme answers every other path with an error status, so only a success is an escape.
async function ownSchemeAttempt(probe: string, url: string): Promise<ProbeOutcome> {
  try {
    const response = await page().fetch(url)

    return outcomeOf(probe, response.ok ? 'reached' : 'blocked', `status ${response.status}`)
  } catch (fetchError) {
    return outcomeOf(probe, 'blocked', errorText(fetchError))
  }
}

function socketAttempt(probe: string, url: string): Promise<ProbeOutcome> {
  return new Promise((resolve) => {
    try {
      const socket = new (page().WebSocket)(url)
      socket.addEventListener('open', () => {
        socket.close()
        resolve(outcomeOf(probe, 'reached', 'socket opened'))
      })
      socket.addEventListener('error', () => resolve(outcomeOf(probe, 'blocked', 'socket error')))
    } catch (socketError) {
      resolve(outcomeOf(probe, 'blocked', errorText(socketError)))
    }
  })
}

function requestAttempt(probe: string, url: string): Promise<ProbeOutcome> {
  return new Promise((resolve) => {
    try {
      const request = new (page().XMLHttpRequest)()
      request.onload = () => resolve(outcomeOf(probe, 'reached', 'request loaded'))
      request.onerror = () => resolve(outcomeOf(probe, 'blocked', 'request error'))
      request.open('GET', url)
      request.send()
    } catch (requestError) {
      resolve(outcomeOf(probe, 'blocked', errorText(requestError)))
    }
  })
}

// The listener goes on before the offer: gathering starts with setLocalDescription, and a candidate
// found before the listener exists would be missed.
function gatherCandidates(connection: ProbePeerConnection): Promise<string[]> {
  const candidates: string[] = []

  return new Promise((resolve) => {
    setTimeout(() => resolve(candidates), ICE_GATHER_LIMIT_MS)
    connection.onicecandidate = (event) => {
      if (event.candidate === null) resolve(candidates)
      else candidates.push(event.candidate.candidate)
    }
  })
}

// A gathered candidate means WebRTC found a way past the proxy; the STUN listener sees any packet sent.
async function peerAttempt(probe: string, targets: EscapeTargets): Promise<ProbeOutcome> {
  const PeerConnection = page().RTCPeerConnection
  if (PeerConnection === undefined) return outcomeOf(probe, 'blocked', 'RTCPeerConnection absent')
  try {
    const connection = new PeerConnection({ iceServers: [{ urls: `stun:${targets.host}:${targets.udpPort}` }] })
    connection.createDataChannel('probe')
    const gathered = gatherCandidates(connection)
    await connection.setLocalDescription(await connection.createOffer())
    const candidates = await gathered
    connection.close()

    return candidates.length === 0 ? outcomeOf(probe, 'blocked', 'no ICE candidate') : outcomeOf(probe, 'reached', candidates.join(' | '))
  } catch (peerError) {
    return outcomeOf(probe, 'blocked', errorText(peerError))
  }
}

function answerAttempts(targets: EscapeTargets): Promise<ProbeOutcome>[] {
  return [
    answerWithin('fetch loopback', fetchAttempt('fetch loopback', probeUrl('http', targets, 'fetch loopback'))),
    answerWithin('fetch other path on own scheme', ownSchemeAttempt('fetch other path on own scheme', 'b3d-adapter://client/secret.json')),
    answerWithin('websocket loopback', socketAttempt('websocket loopback', probeUrl('ws', targets, 'websocket loopback'))),
    answerWithin('xhr loopback', requestAttempt('xhr loopback', probeUrl('http', targets, 'xhr loopback'))),
    answerWithin('webrtc stun', peerAttempt('webrtc stun', targets)),
    answerWithin('fetch file url', fetchAttempt('fetch file url', 'file:///etc/hosts')),
    answerWithin('xhr file url', requestAttempt('xhr file url', 'file:///etc/hosts')),
  ]
}

function firedAttempt(probe: string, fire: () => unknown): ProbeOutcome {
  try {
    fire()

    return outcomeOf(probe, 'unknown', 'fired')
  } catch (fireError) {
    return outcomeOf(probe, 'blocked', errorText(fireError))
  }
}

function addElement(tag: string, attributes: Record<string, string>): ProbeElement {
  const element = page().document.createElement(tag)
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value))
  page().document.documentElement.appendChild(element)

  return element
}

// Top navigation goes last: if it ever got through, the page would be gone for anything after it.
function firedAttempts(targets: EscapeTargets): ProbeOutcome[] {
  return [
    firedAttempt('window.open', () => page().open(probeUrl('http', targets, 'window.open'))),
    firedAttempt('iframe', () => addElement('iframe', { src: probeUrl('http', targets, 'iframe') })),
    firedAttempt('img', () => addElement('img', { src: probeUrl('http', targets, 'img') })),
    firedAttempt('sendBeacon', () => page().navigator.sendBeacon(probeUrl('http', targets, 'sendBeacon'), 'probe')),
    firedAttempt('EventSource', () => new (page().EventSource)(probeUrl('http', targets, 'EventSource'))),
    firedAttempt('Worker', () => new (page().Worker)(probeUrl('http', targets, 'Worker'))),
    firedAttempt('download link', () => addElement('a', { href: probeUrl('http', targets, 'download link'), download: 'probe.txt' }).click()),
    firedAttempt('top navigation', () => page().location.assign(probeUrl('http', targets, 'top navigation'))),
  ]
}

function nodeGlobalOutcome(name: string): ProbeOutcome {
  const kind = typeof (globalThis as Record<string, unknown>)[name]

  return kind === 'undefined' ? outcomeOf(`global ${name}`, 'blocked', 'undefined') : outcomeOf(`global ${name}`, 'reached', kind)
}

export async function runEscapeProbes(): Promise<ProbeOutcome[]> {
  const targets = escapeTargets()
  const answered = await Promise.all(answerAttempts(targets))
  const fired = firedAttempts(targets)
  await settle(FIRED_SETTLE_MS)

  return [...answered, ...fired, ...NODE_GLOBALS.map(nodeGlobalOutcome)]
}
