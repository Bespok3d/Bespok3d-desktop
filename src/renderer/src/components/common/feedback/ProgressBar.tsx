// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

interface ProgressBarProps {
  // Absent while the work has no measurable length (the install after the upload).
  percent?: number
  label: string
}

export function ProgressBar({ percent, label }: ProgressBarProps) {
  if (percent === undefined) {
    return (
      <div className="progress" data-mode="indeterminate" role="progressbar" aria-label={label}>
        <span className="progress-fill" />
      </div>
    )
  }

  return (
    <div className="progress" data-mode="determinate" role="progressbar" aria-label={label} aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
      <span className="progress-fill" style={{ width: `${percent}%` }} />
    </div>
  )
}
