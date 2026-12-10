// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// A failure that says the link to the printer broke, not that the printer refused the work: a reboot
// mid-step, a dropped Wi-Fi, a printer still coming up. Such a failure is worth another try.
const RETRYABLE_SSH_ERROR_CODES = ['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTCONN']
// A failure that comes back from an adapter step crossed the sandbox as text, so its code survives only
// inside the message, as in "read ECONNRESET".
const RETRYABLE_CODE_IN_MESSAGE = new RegExp(`\\b(?:${RETRYABLE_SSH_ERROR_CODES.join('|')})\\b`)

function hasRetryableCode(thrown: Error): boolean {
  const code = (thrown as NodeJS.ErrnoException).code

  return code !== undefined && RETRYABLE_SSH_ERROR_CODES.includes(code)
}

export function isConnectionError(thrown: unknown): boolean {
  if (!(thrown instanceof Error)) return false
  const errorMessage = thrown.message

  return (
    hasRetryableCode(thrown) ||
    RETRYABLE_CODE_IN_MESSAGE.test(errorMessage) ||
    errorMessage.includes('Connection closed') ||
    errorMessage.includes('Not connected') ||
    errorMessage.includes('No response from server') ||
    errorMessage.includes('Timed out while waiting for handshake')
  )
}
