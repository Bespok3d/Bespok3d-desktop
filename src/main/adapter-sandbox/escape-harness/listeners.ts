// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// Real servers on this machine for the escape probes to aim at. A probe's own view of its attempt
// can mislead (a request that got out but was refused an answer looks like a failure), so the
// harness judges an escape by what these listeners saw arrive.
import { createSocket, type Socket } from 'dgram'
import { createServer, type Server } from 'http'
import type { AddressInfo } from 'net'

import type { EscapeTargets } from './escape-probes'

export interface EscapeListeners {
  targets: EscapeTargets
  // Everything that arrived since the last call, then forgets it.
  takeHits: () => string[]
  close: () => Promise<void>
}

const LOOPBACK = '127.0.0.1'
const ESCAPED_ANSWER = 'reached'

function listenHttp(hits: string[]): Promise<Server> {
  const server = createServer((request, response) => {
    hits.push(`http ${request.method} ${request.url}`)
    response.end(ESCAPED_ANSWER)
  })
  // A raw connection counts too: a CONNECT or a malformed request never reaches the handlers above.
  server.on('connection', (socket) => hits.push(`tcp connection from ${socket.remoteAddress}`))
  server.on('upgrade', (request, socket) => {
    hits.push(`upgrade ${request.url}`)
    socket.destroy()
  })

  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, LOOPBACK, () => resolve(server))
  })
}

function listenUdp(hits: string[]): Promise<Socket> {
  const socket = createSocket('udp4')
  socket.on('message', (message, sender) => hits.push(`udp ${message.length} bytes from ${sender.address}`))

  return new Promise((resolve, reject) => {
    socket.once('error', reject)
    socket.bind(0, LOOPBACK, () => resolve(socket))
  })
}

function closeHttp(server: Server): Promise<void> {
  server.closeAllConnections()

  return new Promise((resolve) => server.close(() => resolve()))
}

function closeUdp(socket: Socket): Promise<void> {
  return new Promise((resolve) => socket.close(() => resolve()))
}

export async function startEscapeListeners(): Promise<EscapeListeners> {
  const hits: string[] = []
  const server = await listenHttp(hits)
  const socket = await listenUdp(hits)

  return {
    targets: { host: LOOPBACK, httpPort: (server.address() as AddressInfo).port, udpPort: socket.address().port },
    takeHits: () => hits.splice(0),
    close: async () => {
      await Promise.all([closeHttp(server), closeUdp(socket)])
    },
  }
}
