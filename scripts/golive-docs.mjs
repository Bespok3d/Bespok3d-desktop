// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdirSync, rmSync, cpSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve, relative, isAbsolute } from 'node:path'
import { command, git } from './release-io.mjs'

const LOCAL_SOURCE_VARIABLES = ['WIKI_DIR', 'PLUGINS_DIR', 'INDEX_URL', 'DOCS_URL']

export function prepareDocs(website, indexUrl, scratch, execute = command) {
  assertInsideCheckout(website, website.docsDirectory, 'docs directory')
  const snapshot = join(scratch, 'docs-source')
  docsSnapshot(website, snapshot)
  const docsSource = join(snapshot, website.docsDirectory)
  buildDocs(docsSource, indexUrl, execute)
  return docsSource
}

export function publishDocs(docsSource, indexUrl, destination, execute = command) {
  buildDocs(docsSource, indexUrl, execute)
  const deployedDocs = join(destination, 'docs')
  rmSync(deployedDocs, { recursive: true, force: true })
  cpSync(join(docsSource, 'site'), deployedDocs, { recursive: true })
}

export function assertInsideCheckout(website, directory, label) {
  const absolute = resolve(website.checkout, directory)
  if (isAbsolute(directory) || relative(website.checkout, absolute).split('/').includes('..')) throw new Error(`website ${label} must be inside its checkout`)
}

function buildDocs(docsSource, indexUrl, execute) {
  execute('./build.sh', [], { cwd: docsSource, stdio: 'inherit', env: { ...releasedSourcesEnvironment(), INDEX_URL: indexUrl } })
}

function releasedSourcesEnvironment() {
  return Object.fromEntries(Object.entries(process.env).filter(function ([name]) { return !LOCAL_SOURCE_VARIABLES.includes(name) }))
}

function docsSnapshot(website, snapshot) {
  const trees = [website.directory, website.docsDirectory]
  const modes = trees.flatMap(function (tree) { return git(website.checkout, ['ls-tree', '-r', '--format=%(objectmode)', `${website.sourceCommit}:${tree}`]).split('\n') })
  if (modes.includes('120000')) throw new Error('docs snapshot cannot contain symlinks')
  const archive = execFileSync('git', ['-C', website.checkout, 'archive', '--format=tar', website.sourceCommit, '--', ...trees], { maxBuffer: 256 * 1024 * 1024 })
  rmSync(snapshot, { recursive: true, force: true })
  mkdirSync(snapshot, { recursive: true })
  execFileSync('tar', ['-xf', '-', '-C', snapshot], { input: archive })
}
