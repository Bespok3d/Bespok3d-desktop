// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The streamed events a test pushes into the mocked window.b3d, one channel per push the app subscribes to.
import { vi } from 'vitest'
import type { DiscoveredPrinterRecord } from '../env'
import type { AddLocalResult } from '../data/types'
import type { BatchProgressEvent, UploadProgressEvent } from '../../../main/daemon-client/feeds/install-progress'
import type { LinkRefusal } from '../../../main/external-link'

// A driveable event channel: components register a callback (and get an unsubscribe), tests push
// synthetic events through `emit`. The on* IPC mocks MUST return this unsubscribe, or the success
// paths in usePluginOps / usePrintState / useEnrollment throw on teardown.
interface Channel<Event> {
  register: (callback: (event: Event) => void) => () => void
  emit: (event: Event) => void
}

function makeChannel<Event>(): Channel<Event> {
  var callbacks: Array<(event: Event) => void> = []
  function register(callback: (event: Event) => void): () => void {
    callbacks.push(callback)

    return function unregister() {
      callbacks = callbacks.filter((existing) => existing !== callback)
    }
  }
  function emit(event: Event): void {
    callbacks.forEach((callback) => callback(event))
  }

  return { register, emit }
}

export type BatchProgressPush = { printerId: string; event: BatchProgressEvent }

export interface Channels {
  enrollProgress: Channel<EnrollProgressEvent>
  pluginProgress: Channel<PluginProgressEvent>
  batchProgress: Channel<BatchProgressPush>
  uploadProgress: Channel<UploadProgressEvent>
  pluginLog: Channel<PluginLogPush>
  printState: Channel<PrintStateEvent>
  activeWatch: Channel<ActiveWatchEvent>
  found: Channel<DiscoveredPrinterRecord>
  localAdded: Channel<AddLocalResult>
  updateAvailable: Channel<UpdateAvailablePayload>
  upToDate: Channel<string>
  downloadProgress: Channel<number>
  updateDownloaded: Channel<string>
  updateError: Channel<UpdateErrorPayload>
  openAbout: Channel<void>
  openSettings: Channel<void>
  openSettingsFromMenu: Channel<void>
  linkRefused: Channel<LinkRefusal>
  secretsUnreadable: Channel<string[]>
}

export function makeChannels(): Channels {
  return {
    enrollProgress: makeChannel(), pluginProgress: makeChannel(), batchProgress: makeChannel(),
    uploadProgress: makeChannel(),
    pluginLog: makeChannel(),
    printState: makeChannel(),
    activeWatch: makeChannel(),
    found: makeChannel(), localAdded: makeChannel(), updateAvailable: makeChannel(),
    upToDate: makeChannel(), downloadProgress: makeChannel(), updateDownloaded: makeChannel(),
    updateError: makeChannel(), openAbout: makeChannel(), openSettings: makeChannel(),
    openSettingsFromMenu: makeChannel(), linkRefused: makeChannel(), secretsUnreadable: makeChannel(),
  }
}

// The handle a test uses to push streamed events for the surface under test.
export interface Emit {
  enrollProgress: (event: EnrollProgressEvent) => void
  pluginProgress: (event: PluginProgressEvent) => void
  batchProgress: (push: BatchProgressPush) => void
  uploadProgress: (event: UploadProgressEvent) => void
  pluginLog: (event: PluginLogPush) => void
  printState: (event: PrintStateEvent) => void
  activeWatch: (event: ActiveWatchEvent) => void
  found: (printer: DiscoveredPrinterRecord) => void
  localAdded: (result: AddLocalResult) => void
  updateAvailable: (payload: UpdateAvailablePayload) => void
  upToDate: (version: string) => void
  downloadProgress: (percent: number) => void
  updateDownloaded: (version: string) => void
  updateError: (payload: UpdateErrorPayload) => void
  openSettingsFromMenu: () => void
  openUpdateSettings: () => void
  openAbout: () => void
  linkRefused: (refusal: LinkRefusal) => void
  secretsUnreadable: (unreadableKeys: string[]) => void
}

export function makeEmit(channels: Channels): Emit {
  return {
    enrollProgress: channels.enrollProgress.emit, pluginProgress: channels.pluginProgress.emit,
    batchProgress: channels.batchProgress.emit,
    uploadProgress: channels.uploadProgress.emit,
    pluginLog: channels.pluginLog.emit,
    printState: channels.printState.emit, activeWatch: channels.activeWatch.emit, found: channels.found.emit,
    localAdded: channels.localAdded.emit, updateAvailable: channels.updateAvailable.emit,
    upToDate: channels.upToDate.emit, downloadProgress: channels.downloadProgress.emit,
    updateDownloaded: channels.updateDownloaded.emit, updateError: channels.updateError.emit,
    openSettingsFromMenu: () => channels.openSettingsFromMenu.emit(), openUpdateSettings: () => channels.openSettings.emit(),
    openAbout: () => channels.openAbout.emit(),
    linkRefused: channels.linkRefused.emit, secretsUnreadable: channels.secretsUnreadable.emit,
  }
}

export function sub<Event>(channel: Channel<Event>): (callback: (event: Event) => void) => () => void {
  return vi.fn(channel.register)
}
