// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The tiny web server the app reads instead of the official list: the control page, the signed list
// the buttons set, and the packages it names. Everything lives in memory for the one run.
import { createServer } from 'node:http'
import { detachedSignature } from './packages.mjs'
import { controlPage } from './page.mjs'
import { afterAction, isOffered, packageFileName, servedList, START } from './world.mjs'

const KEPT_REQUESTS = 40
const ACTION_PATH = /^\/action\/([a-z0-9-]+)$/
const PACKAGE_PATH = /^\/packages\/([^/]+)$/

// The list is signed when a button sets it, so every read the app makes gets the same bytes.
async function publish(simulation, world) {
  const listBytes = Buffer.from(JSON.stringify(servedList(world, simulation.u1Entry, simulation.baseUrl, simulation.runKey.fingerprint), null, 2))
  const listSignature = await detachedSignature(listBytes, simulation.runKey)
  Object.assign(simulation, { world, listBytes, listSignature })
}

// A pulled version is no longer downloadable, as on a real list.
function packageBytesAt(simulation, fileName) {
  const variantKey = simulation.world.listed.find((listedKey) => packageFileName(listedKey) === fileName && isOffered(simulation.world, listedKey))

  return variantKey ? simulation.packages.get(variantKey) : undefined
}

function appAnswer(simulation, path) {
  if (path === '/index.json') return { status: 200, type: 'application/json', body: simulation.listBytes }
  if (path === '/index.json.sig') return { status: 200, type: 'text/plain', body: simulation.listSignature }
  const packageBytes = packageBytesAt(simulation, PACKAGE_PATH.exec(path)?.[1])

  return packageBytes ? { status: 200, type: 'application/octet-stream', body: packageBytes } : { status: 404, type: 'text/plain', body: 'not in the list' }
}

function remember(simulation, request, status) {
  const entry = { at: new Date().toISOString().slice(11, 19), method: request.method, path: request.url, status }
  simulation.requests = [entry, ...simulation.requests].slice(0, KEPT_REQUESTS)
}

// Actions run one after another: each one starts from the list the previous one published, so two
// quick clicks never lose a change. A failed action still lets the next one run.
function queuedPublish(simulation, actionName) {
  const published = simulation.publishing.then(() => publish(simulation, afterAction(simulation.world, actionName)))
  simulation.publishing = published.catch(() => undefined)

  return published
}

async function answerAction(simulation, actionName, response) {
  await queuedPublish(simulation, actionName)
  response.writeHead(303, { Location: '/' }).end()
}

// What the browser asks for: the page itself, the list to look at, the tab icon. Never logged, so
// the log shows only the app's own reads.
function pageAnswer(simulation, path) {
  if (path === '/') return { status: 200, type: 'text/html; charset=utf-8', body: controlPage(simulation) }
  if (path === '/view/index.json') return { status: 200, type: 'application/json', body: simulation.listBytes }
  if (path === '/favicon.ico') return { status: 204, type: 'text/plain', body: '' }

  return undefined
}

function answer(simulation, request, response) {
  const path = new URL(request.url, simulation.baseUrl).pathname
  const actionName = ACTION_PATH.exec(path)?.[1]
  if (request.method === 'POST' && actionName) return answerAction(simulation, actionName, response)
  const pageRead = pageAnswer(simulation, path)
  if (pageRead) return response.writeHead(pageRead.status, { 'Content-Type': pageRead.type }).end(pageRead.body)
  const appRead = appAnswer(simulation, path)
  remember(simulation, request, appRead.status)
  response.writeHead(appRead.status, { 'Content-Type': appRead.type, 'Cache-Control': 'no-store' }).end(appRead.body)
}

function listening(server) {
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)))
}

// A request that fails inside the server answers 500 and is printed; the run goes on.
function answerOrFail(simulation, request, response) {
  Promise.resolve().then(() => answer(simulation, request, response)).catch((serverError) => {
    console.error('[adapter simulator]', serverError)
    response.writeHead(500).end(String(serverError))
  })
}

export async function startSimulator({ u1Entry, packages, runKey }) {
  const simulation = { u1Entry, packages, runKey, baseUrl: '', world: START, requests: [], publishing: Promise.resolve() }
  const server = createServer((request, response) => answerOrFail(simulation, request, response))
  simulation.baseUrl = `http://127.0.0.1:${await listening(server)}`
  await publish(simulation, START)

  return { server, simulation }
}
