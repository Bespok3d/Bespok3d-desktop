// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// The simulator's keys and packages. Each run makes its own key and signs with it everything it
// serves: the list, and each adapter package rebuilt from the real U1 package with a new name or
// version in its manifest. The app trusts that key only for this run, so the whole production proof
// (list signature, package signature, files list) runs exactly as it does against the org's list.
import AdmZip from 'adm-zip'
import * as openpgp from 'openpgp'
import { renamedFields, VARIANTS } from './world.mjs'

export async function makeRunKey() {
  const { privateKey, publicKey } = await openpgp.generateKey({ userIDs: [{ name: 'Adapter simulator run' }], format: 'armored' })
  const signingKey = await openpgp.readPrivateKey({ armoredKey: privateKey })

  return { publicKey, signingKey, fingerprint: signingKey.getFingerprint() }
}

// A detached armored signature over the exact bytes, the form the app checks for the list and for a
// package's manifest.json.sig.
export async function detachedSignature(signedBytes, runKey) {
  const message = await openpgp.createMessage({ binary: signedBytes })

  return openpgp.sign({ message, signingKeys: runKey.signingKey, detached: true, format: 'armored' })
}

function renamedManifest(manifest, variantKey) {
  const { vendor, description } = VARIANTS[variantKey]
  const adapter = vendor ? { ...manifest.adapter, vendor, description } : manifest.adapter

  return { ...manifest, ...renamedFields(variantKey), adapter }
}

// The files list keeps its sha256s: only manifest.json changes, and it is outside that list by design.
export async function variantPackage(u1PackageBytes, variantKey, runKey) {
  const archive = new AdmZip(u1PackageBytes)
  const manifest = JSON.parse(archive.readAsText('manifest.json'))
  const manifestBytes = Buffer.from(JSON.stringify(renamedManifest(manifest, variantKey), null, 2))
  const signature = await detachedSignature(manifestBytes, runKey)
  archive.deleteFile('manifest.json.sig')
  archive.updateFile('manifest.json', manifestBytes)
  archive.addFile('manifest.json.sig', Buffer.from(signature))

  return archive.toBuffer()
}

export async function allVariantPackages(u1PackageBytes, runKey) {
  const variantKeys = Object.keys(VARIANTS)
  const packages = await Promise.all(variantKeys.map((variantKey) => variantPackage(u1PackageBytes, variantKey, runKey)))

  return new Map(variantKeys.map((variantKey, position) => [variantKey, packages[position]]))
}
