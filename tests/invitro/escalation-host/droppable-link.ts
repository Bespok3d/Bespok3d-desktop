// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { connect as openTcp, createServer } from 'net'
import type { AddressInfo, Server, Socket } from 'net'

// A TCP relay between the app and the escalation host that the test can cut at any moment. Cutting it
// destroys both sides at once, which is what a Wi-Fi drop or a pulled cable looks like to sshd: the
// session dies mid-command with no clean SSH close.

export interface DroppableLink {
  port: number
  drop: () => void
  close: () => Promise<void>
}

function relay(appSide: Socket, hostSide: Socket, liveSockets: Set<Socket>): void {
  liveSockets.add(appSide)
  liveSockets.add(hostSide)
  appSide.on('error', () => hostSide.destroy())
  hostSide.on('error', () => appSide.destroy())
  appSide.on('close', () => liveSockets.delete(appSide))
  hostSide.on('close', () => liveSockets.delete(hostSide))
  appSide.pipe(hostSide).pipe(appSide)
}

function listen(server: Server, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, host, () => resolve((server.address() as AddressInfo).port))
  })
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((closeError) => (closeError ? reject(closeError) : resolve()))
  })
}

function dropAll(liveSockets: Set<Socket>): void {
  liveSockets.forEach((socket) => socket.destroy())
}

async function closeLink(server: Server, liveSockets: Set<Socket>): Promise<void> {
  dropAll(liveSockets)
  await closeServer(server)
}

export async function openDroppableLink(host: string, targetPort: number): Promise<DroppableLink> {
  const liveSockets = new Set<Socket>()
  const server = createServer((appSide) => relay(appSide, openTcp(targetPort, host), liveSockets))
  const port = await listen(server, host)

  return { port, drop: () => dropAll(liveSockets), close: () => closeLink(server, liveSockets) }
}
