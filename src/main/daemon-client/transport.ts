// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { request as httpsRequest, Agent } from 'https'
import type { ClientRequest, IncomingMessage } from 'http'
import type { PrinterRecord } from '../printers'
import { DAEMON_PORT } from '../printers/ports'
import { printerSaysItIsAtWork } from './printer-at-work'
import { streamUpload } from './upload'
import { READS_CODED_REFUSALS } from './coded-refusals-header'

export type UploadProgressFn = (sentBytes: number, totalBytes: number) => void

// Finds the address a printer answers on right now (its recorded IP plus fresh discovery sightings),
// persisting any change. Injected by the main process at startup (setAddressResolver) so this transport
// stays decoupled from the printers/electron modules; defaults to a no-op so tests and any caller that
// never wired it simply keep the old single-address behavior.
export type AddressResolver = (printerId: string) => Promise<string>

const addressResolver: { resolve: AddressResolver } = { resolve: async () => '' }

export function setAddressResolver(resolver: AddressResolver): void {
  addressResolver.resolve = resolver
}

// Every daemon request is bounded so a daemon that holds the TCP port open but never answers HTTP
// (mid-restart, or wedged) can never hang the UI. Quick reads use the short default; long ops
// (install, recover, teardown, ...) pass the generous bound, which still beats an infinite hang.
// The bounds count silence, not total time, and a long op keeps waiting for as long as the printer
// says it is still at work on it (its safety net alone can take close to ten minutes).
export const DEFAULT_DAEMON_TIMEOUT_MS = 8000
export const LONG_OP_TIMEOUT_MS = 300000

export function makeAgent(daemonCert: string): Agent {
  // Cert is pinned by public key; skip hostname check, keep chain verification
  return new Agent({ ca: daemonCert, rejectUnauthorized: true, checkServerIdentity: () => undefined })
}

export class DaemonHttpError extends Error {
  statusCode: number
  detail: unknown
  constructor(statusCode: number, detail: unknown, message: string) {
    super(message)
    this.name = 'DaemonHttpError'
    this.statusCode = statusCode
    this.detail = detail
  }
}

// A route the daemon does not have (it predates it) or an item it no longer holds.
export function isNotFound(failure: unknown): boolean {
  return failure instanceof DaemonHttpError && failure.statusCode === 404
}

// The daemon's 409 names why it refused in `detail.error`.
export function printerRefusedFor(failure: unknown, refusalReason: string): boolean {
  return failure instanceof DaemonHttpError && failure.statusCode === 409
    && (failure.detail as { error?: string } | null)?.error === refusalReason
}

// A port that turns the app away, as while the printer's service restarts. A printer that stays silent
// is not one: every try has already waited out the full silence bound.
const SERVICE_DOWN_CODES = new Set(['ECONNREFUSED', 'ECONNRESET'])

// A failure the printer gets past on its own: its service is down for a moment, or it failed on its
// side (a 5xx). A 4xx is the printer's answer, the same on every try.
export function printerMayAnswerLater(failure: unknown): boolean {
  if (failure instanceof DaemonHttpError) return failure.statusCode >= 500

  return SERVICE_DOWN_CODES.has((failure as NodeJS.ErrnoException | null)?.code ?? '')
}

function parseDaemonDetail(text: string): unknown {
  try {
    return (JSON.parse(text) as { detail?: unknown }).detail ?? text
  } catch {
    return text
  }
}

// Collect a daemon HTTP response body, reject on a >=400 (as DaemonHttpError carrying the parsed
// detail), else hand the raw bytes to onBody. A body that is a file, not text, is never decoded.
function collectResponseBytes(res: IncomingMessage, onBody: (body: Buffer) => void, reject: (error: Error) => void): void {
  const chunks: Buffer[] = []
  res.on('data', (chunk: Buffer) => chunks.push(chunk))
  res.on('end', () => {
    const body = Buffer.concat(chunks)
    if (res.statusCode && res.statusCode >= 400) {
      const text = body.toString('utf-8')
      reject(new DaemonHttpError(res.statusCode, parseDaemonDetail(text), `daemon ${res.statusCode}: ${text}`))

      return
    }
    onBody(body)
  })
}

// The same, with the body as text. Shared by the pinned-agent doRequest and the unauthenticated
// requestAccess so both classify failures the same way.
export function collectResponse(res: IncomingMessage, onText: (text: string) => void, reject: (error: Error) => void): void {
  collectResponseBytes(res, (body) => onText(body.toString('utf-8')), reject)
}

interface DaemonRequestOptions {
  method: string,
  path: string,
  body?: Buffer,
  contentType?: string,
  timeoutMs?: number,
  onUploadProgress?: UploadProgressFn,
  port: number
}

// Only a long op waits on the printer's word. A quick read that goes silent means a wedged daemon,
// whatever the printer reports about other work, so it must still fail fast.
function keepsWaitingOnThePrinter(printerId: string, timeoutMs: number): boolean {
  return timeoutMs >= LONG_OP_TIMEOUT_MS && printerSaysItIsAtWork(printerId)
}

function giveUpAfterSilence(req: ClientRequest, printerId: string, timeoutMs: number): void {
  req.setTimeout(timeoutMs, () => {
    if (keepsWaitingOnThePrinter(printerId, timeoutMs)) {
      giveUpAfterSilence(req, printerId, timeoutMs)

      return
    }
    req.destroy(new Error('daemon request timed out'))
  })
}

function doRequestAt(record: PrinterRecord, requestOptions: DaemonRequestOptions): Promise<Buffer> {
  const { method, path, body, contentType, onUploadProgress, port } = requestOptions
  const timeoutMs = requestOptions.timeoutMs ?? DEFAULT_DAEMON_TIMEOUT_MS

  return new Promise((resolve, reject) => {
    const agent = makeAgent(record.daemonCert!)
    const headers: Record<string, string | number> = {
      Authorization: `Bearer ${record.daemonToken!}`,
      ...READS_CODED_REFUSALS,
    }
    if (body && contentType) {
      headers['Content-Type'] = contentType
      headers['Content-Length'] = body.length
    }
    const req = httpsRequest(
      { hostname: record.ip, port, path, method, agent, headers },
      (res) => collectResponseBytes(res, resolve, reject),
    )
    req.on('error', reject)
    giveUpAfterSilence(req, record.id, timeoutMs)
    if (body && onUploadProgress) streamUpload(req, body, onUploadProgress).catch(reject)
    else { if (body) req.write(body); req.end() }
  })
}

// A DaemonHttpError means the daemon answered (a 4xx/5xx); anything else is a transport failure: the
// daemon could not be reached at this address. A flip-flopping DHCP lease is exactly that, so it is the
// signal to look for the printer at a new address and retry, rather than to give up.
function isUnreachable(error: unknown): boolean {
  return !(error instanceof DaemonHttpError)
}

// Every daemon call goes through here, so this is where the app tolerates a printer that moved. On a
// transport failure (refused / timed out / host down, the DHCP-flap symptom) it resolves the address
// the printer answers on right now (probing its recorded IP plus every fresh discovery sighting),
// persists it, and retries there once. A basic user never has to know the IP changed: the op just
// works. A real HTTP error is passed straight through; a retry is skipped when no better address exists.
async function requestFollowingTheAddress(record: PrinterRecord, requestOptions: DaemonRequestOptions): Promise<Buffer> {
  try {
    return await doRequestAt(record, requestOptions)
  } catch (error) {
    if (!isUnreachable(error)) throw error
    const liveIp = await addressResolver.resolve(record.id)
    if (!liveIp || liveIp === record.ip) throw error

    return doRequestAt({ ...record, ip: liveIp }, requestOptions)
  }
}

export async function doRequest(
  record: PrinterRecord,
  method: string,
  path: string,
  body?: Buffer,
  contentType?: string,
  timeoutMs: number = DEFAULT_DAEMON_TIMEOUT_MS,
  onUploadProgress?: UploadProgressFn,
  port = DAEMON_PORT,
): Promise<string> {
  const responseBody = await requestFollowingTheAddress(record, { method, path, body, contentType, timeoutMs, onUploadProgress, port })

  return responseBody.toString('utf-8')
}

// A GET whose answer is a file (an archive), handed over as the bytes the daemon sent.
export function doRequestBytes(record: PrinterRecord, path: string, timeoutMs: number): Promise<Buffer> {
  return requestFollowingTheAddress(record, { method: 'GET', path, timeoutMs, port: DAEMON_PORT })
}
