// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The control page: one button per publishing event, the list as the app will read it, and the
// requests the app made, newest first, so each click can be followed into the app.
import { ACTIONS, VARIANTS } from './world.mjs'

function escaped(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function actionButton([actionName, action]) {
  return `<form method="post" action="/action/${actionName}"><button>${escaped(action.label)}</button></form>`
}

function pulledNote(pulledReason) {
  return pulledReason === undefined ? '' : ` <i>pulled: ${escaped(pulledReason)}</i>`
}

function listedRow(world, variantKey) {
  const variant = VARIANTS[variantKey]

  return `<li>${escaped(variant.title ?? 'Snapmaker U1')} <b>${escaped(variant.version)}</b> <code>${escaped(variant.id)}</code>${pulledNote(world.pulled[variantKey])}</li>`
}

function requestRow(request) {
  return `<li><code>${escaped(request.at)}</code> ${escaped(request.method)} ${escaped(request.path)} → ${escaped(request.status)}</li>`
}

const STYLE = 'body{font:15px system-ui;margin:2em;max-width:52em}button{font:inherit;margin:.2em 0;padding:.4em .8em}form{margin:0}'

export function controlPage(simulation) {
  const { world } = simulation
  const listedRows = world.listed.length > 0 ? world.listed.map((variantKey) => listedRow(world, variantKey)).join('') : '<li>No adapter at all</li>'

  return `<!doctype html><html><head><meta charset="utf-8"><title>Adapter simulator</title><style>${STYLE}</style></head><body>
<h1>Adapter simulator</h1>
<p>Click a button, then in the app open the store or press its refresh wheel. The notification area tells you what changed and offers the update or rollback button; Settings › Adapters and Add printer show the result.</p>
${Object.entries(ACTIONS).map(actionButton).join('\n')}
<h2>The list now carries</h2><ul>${listedRows}</ul>
<p><a href="/view/index.json">The list the app reads</a> (signed with this run's key; opening it here is not logged)</p>
<h2>What the app asked for</h2><ul>${simulation.requests.map(requestRow).join('')}</ul>
</body></html>`
}
