# Bespok3d 0.7.8 beta

### Install and update from the plugin card

Install and Update now work right on the plugin card. The card shows the progress, says when it waits
for a setting you must fill in, and shows the version when it is done.

### Installs wait for the end of a print

While a print is running, the main button says "Queue install" instead. The plugin installs by itself
when the print ends, and "Remove from queue" takes it out before that.

### Plugins can update themselves

Switch it on in a plugin's Overview. The plugin then updates on its channel, and the app tells you when
it did. Settings has a new Auto-update page that lists these plugins and lets you stop any of them.

### Choose your release channels

The first time you open the app with a printer, a redesigned window explains each release channel and
lets you turn each one on or off. LTS, Stable and RC are on. A plugin that publishes only on channels
you switched off is hidden in the store, and one you installed stays listed.

Every channel exists on Live and on Staging. Live is for plugins that need only their author and their
users. Staging is for plugins that need something this app does not support yet, and they move to Live
when the Staging app does.

### Notification settings and a "New in the store" notice

Settings has a new Notifications page. Turn each kind of message on or off: channel updates, new
plugins, updates available, and auto-update done. A new plugin in your lists shows a "New in the
store" notice.

### A plugin's versions in one place

A plugin's Versions tab lists every version, newest first, with its download count when known. Each
channel has one coloured letter, and trust has its own plain grey badge. A plugin you added from a
file shows a plain "Local" badge.

### Settings are asked before you install

A plugin that needs settings opens them first, filled with a good start and each with a line that
explains it. Installing several plugins shows every setting on one screen. A password or token is
typed in a hidden field. A new setting an update brings is asked about before it installs.

### Erase a plugin's data when you remove it

Removing a plugin now asks first. You can also erase its data from the printer, and save a backup of
that data to a file before anything is erased.

### Plugins that run as root say so

A plugin that runs with full control of the printer shows "Runs as root" on its store page before you
install it. A plugin whose list does not say yet shows "May run as root".

### New printer kinds need no app update

The app picks a printer's adapter from what each adapter says about its own printers. A printer that
announces OctoPrint, PrusaLink, Repetier or Moonraker shows in the scan list, and you choose its
adapter. Adapters are now signed files, checked every time, and they run in a locked-down sandbox.

### Log in to a printer with a key or a password

A printer whose login is not root can now be added. The login form takes a key file or a password, and
asks how to become root: sudo or su -.

### Messages in your language

The printer's and the app's refusals, and every install step, now read in your language.

### Safer links, logins and files

The app opens only web and mail links outside itself, and tells you in the bell when it will not open
one. The main window always shows the app. Printer passwords, tokens and signing keys can be read only
by your own user account. You can keep one sign-in for the regular app and Staging.

### Talk to us on Discord

Settings, About now has a Discord link for questions and help.
