// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// What the simulated official list says at any moment: which adapter versions it carries, and which of
// them its publisher pulled, with the reason the app shows the user. The buttons on the simulator page
// are the publishing events of a real list (a new adapter, an update, a version pulled, an adapter
// pulled), each one a pure step from one world to the next.

export const U1_ID = 'snapmaker-u1'
const KLIPPER_ID = 'sim-klipper'

// The simulated Klipper adapter is the U1 package under another name: enough for the app to list,
// download, prove and show a second adapter, never meant to set a printer up.
export const VARIANTS = {
  'u1-1.2.0': { id: U1_ID, version: '1.2.0' },
  'u1-1.3.0': { id: U1_ID, version: '1.3.0' },
  'klipper-1.0.0': { id: KLIPPER_ID, version: '1.0.0', title: 'Simulated Klipper printer', description: 'A second adapter the simulator lists, to test new adapters.', vendor: 'Simulator', maker: 'Simulator' },
}

export const START = { listed: ['u1-1.2.0'], pulled: {} }

const UPDATE_PULLED_REASON = 'Simulated pull: 1.3.0 had a bug that could stop a print.'
const U1_PULLED_REASON = 'Simulated pull: the U1 adapter is withdrawn while a fault is fixed.'

export const ACTIONS = {
  reset: { label: 'Reset: the list carries U1 1.2.0 only', next: () => START },
  'add-new-adapter': { label: 'Add a new adapter (Simulated Klipper printer 1.0.0)', next: (world) => withVariant(world, 'klipper-1.0.0') },
  'publish-u1-update': { label: 'Publish a U1 update (1.3.0)', next: (world) => withVariant(world, 'u1-1.3.0') },
  'pull-u1-update': { label: 'Pull U1 1.3.0 (the app offers to go back to 1.2.0)', next: (world) => withPulled(world, ['u1-1.3.0'], UPDATE_PULLED_REASON) },
  'pull-u1': { label: 'Pull the U1 adapter from the list (the app keeps it only while a printer uses it)', next: (world) => withPulled(world, ['u1-1.2.0', 'u1-1.3.0'], U1_PULLED_REASON) },
}

// Publishing a version again takes back an earlier pull of it.
function withVariant(world, variantKey) {
  const { [variantKey]: _takenBack, ...stillPulled } = world.pulled
  const listed = world.listed.includes(variantKey) ? world.listed : [...world.listed, variantKey]

  return { listed, pulled: stillPulled }
}

// A pulled version stays in the list, marked with its reason, the way a real list pulls one. Only a
// listed version can be pulled.
function withPulled(world, variantKeys, reason) {
  const newlyPulled = variantKeys.filter((variantKey) => world.listed.includes(variantKey)).map((variantKey) => [variantKey, reason])

  return { listed: world.listed, pulled: { ...world.pulled, ...Object.fromEntries(newlyPulled) } }
}

export function isOffered(world, variantKey) {
  return world.listed.includes(variantKey) && !(variantKey in world.pulled)
}

// An unknown action leaves the list as it was, so a stale page cannot break the run.
export function afterAction(world, actionName) {
  const action = ACTIONS[actionName]

  return action ? action.next(world) : world
}

export function packageFileName(variantKey) {
  const variant = VARIANTS[variantKey]

  return `${variant.id}-${variant.version}.b3`
}

// The fields a renamed variant changes, shared by its list entry and its package manifest.
export function renamedFields(variantKey) {
  const variant = VARIANTS[variantKey]
  const renamed = variant.title ? { title: variant.title, picker: { label: variant.title, maker: variant.maker }, discovery: [] } : {}

  return { ...renamed, name: variant.id, version: variant.version }
}

// The real U1 entry from the app's own packed list, re-addressed and renamed for each variant. Its
// doc and changelog paths point into the packed folder, which the simulator does not serve.
export function listedEntry(u1Entry, variantKey, baseUrl, pulledReason) {
  const { doc_url: _packedDoc, changelog_url: _packedChangelog, ...servedEntry } = u1Entry
  const pulled = pulledReason === undefined ? {} : { pulled_reason: pulledReason }

  return { ...servedEntry, ...renamedFields(variantKey), download_url: `${baseUrl}/packages/${packageFileName(variantKey)}`, ...pulled }
}

export function servedList(world, u1Entry, baseUrl, publisher) {
  return {
    schema_version: 1,
    name: 'Adapter simulator',
    publisher,
    updated: new Date().toISOString().slice(0, 10),
    plugins: [],
    adapters: world.listed.map((variantKey) => listedEntry(u1Entry, variantKey, baseUrl, world.pulled[variantKey])),
  }
}
