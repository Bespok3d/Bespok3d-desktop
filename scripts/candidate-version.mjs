// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

// A Staging version ends in -pre, or in -pre.N once it carries a build number (1.2.3-pre.4).
const CANDIDATE_SUFFIX = /-pre(\.[1-9][0-9]*)?$/

export function isCandidateVersion(version) {
  return typeof version === 'string' && CANDIDATE_SUFFIX.test(version)
}

export function liveVersionOf(candidate) {
  if (!isCandidateVersion(candidate)) throw new Error(`candidate version must end in -pre or -pre.N: ${candidate}`)
  return candidate.replace(CANDIDATE_SUFFIX, '')
}
