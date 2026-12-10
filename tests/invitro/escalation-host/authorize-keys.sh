#!/bin/sh
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# Authorize the public keys read from stdin for every account of the escalation host, so each way of
# becoming root is also reached through a key login. The test makes the keys fresh on every run.
set -eu

public_keys=$(cat)

for account in root sudoer nopass suer; do
    home=$(getent passwd "$account" | cut -d: -f6)
    install -d -m 0700 -o "$account" -g "$account" "$home/.ssh"
    printf '%s\n' "$public_keys" > "$home/.ssh/authorized_keys"
    chown "$account:$account" "$home/.ssh/authorized_keys"
    chmod 0600 "$home/.ssh/authorized_keys"
done
