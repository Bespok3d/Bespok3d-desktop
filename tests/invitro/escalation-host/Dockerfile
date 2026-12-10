# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: AGPL-3.0-or-later
# A Linux printer that does not log in as root, for the login x escalation in-vitro test. One account
# per way of becoming root: root itself, a sudo user that types a password, a NOPASSWD sudo user, and
# a user with no sudo that becomes root with `su -`. No password and no key is baked in: the test sets
# fresh random passwords and authorizes fresh keys on every run, so nothing secret lives in the image.
FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends openssh-server sudo \
    && rm -rf /var/lib/apt/lists/* \
    && mkdir -p /run/sshd \
    && sed -i 's/#\?PermitRootLogin.*/PermitRootLogin yes/' /etc/ssh/sshd_config \
    && sed -i 's/#\?PasswordAuthentication.*/PasswordAuthentication yes/' /etc/ssh/sshd_config \
    && useradd -m -s /bin/sh -G sudo sudoer \
    && useradd -m -s /bin/sh nopass \
    && useradd -m -s /bin/sh suer \
    && echo 'nopass ALL=(ALL:ALL) NOPASSWD: ALL' > /etc/sudoers.d/nopass \
    && chmod 0440 /etc/sudoers.d/nopass

COPY authorize-keys.sh /usr/local/sbin/authorize-keys
RUN chmod 0755 /usr/local/sbin/authorize-keys

EXPOSE 22
CMD ["/usr/sbin/sshd", "-D", "-e"]
