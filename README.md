# noteep

Simple self-hosted notes in the style of Google Keep. One container, several users, and every note
is a readable Markdown file on your disk.

It has checklists, images, labels, colors, pinning, archive, trash, search, older versions, dark
mode, optional 2FA, import from Google Keep and export. It works offline and can be installed as an
app on a phone or a computer. It speaks 20 languages, see `locales/`. The full specification is in
[SPEC.md](SPEC.md) (in Czech).

## Install

You need Docker with Compose. Only one file has to be downloaded:

```bash
mkdir noteep && cd noteep && curl -O https://raw.githubusercontent.com/mpu3000/noteep/main/docker-compose.yml
```

```bash
docker compose up -d
```

The image is made for common processors (amd64) and for ARM (arm64), such as a Raspberry Pi with a 64-bit
system.

Open <http://localhost:8091> and create the administrator account. Do this right after the first
start: until the account exists, anyone who can open the page can create it.

To update:

```bash
docker compose pull && docker compose up -d
```

Your notes stay in the `data` folder next to `docker-compose.yml`.

Every version also keeps its own number, so you can stay on one or go back to it: set for example
`image: ghcr.io/mpu3000/noteep:0.3.0`. An older version does not start with a database that a
newer one has changed. So make a [backup](#backup) before an update and put it back together with the
older version.

To build the image yourself, use this in a clone of the repository:

```bash
docker build -t ghcr.io/mpu3000/noteep:latest . && docker compose up -d
```

## Settings

Everything is optional. Set the variables in `docker-compose.yml`, an update never changes that file.

| Variable           | Default | Meaning                                                                     |
| ------------------ | ------- | --------------------------------------------------------------------------- |
| `TRUST_PROXY`      | `false` | Set to `true` behind a reverse proxy, so sign-in limits see real addresses  |
| `PUBLIC_URL`       |         | Full address of the app. Needed only if the proxy changes the `Host` header |
| `HISTORY_VERSIONS` | `20`    | How many recent versions of a note to keep                                  |
| `HISTORY_DAYS`     | `5`     | From how many earlier days of editing to keep the last version              |
| `PORT`             | `8091`  | Port inside the container                                                   |
| `DATA_DIR`         | `/data` | Data folder inside the container                                            |

## HTTPS and your own domain

With [Caddy](https://caddyserver.com) in the same Docker network, set `TRUST_PROXY=true` and use:

```
noteep.example.com {
	reverse_proxy noteep:8091
}
```

If Caddy runs directly on the host, use `reverse_proxy localhost:8091`.

**About the open port.** Port 8091 is reachable from your network over plain HTTP. That is handy at
home. On a server with a public address it means that passwords could travel unencrypted, and Docker
usually opens the port even past a firewall like ufw. There, let only the proxy in by changing the
port to `"127.0.0.1:8091:8091"`, or remove `ports` when Caddy shares the Docker network.

## Offline and on your phone

**This needs HTTPS** (or `localhost`). On an address like `http://192.168.1.10:8091` noteep works
only with a connection and cannot be installed. That is a rule of the browsers.

To install it as an app:

- **Android:** open noteep in Chrome, then the menu ⋮ and _Install app_ or _Add to Home screen_.
- **iPhone and iPad:** open it in Safari, then the share button and _Add to Home Screen_.
- **Computer:** Chrome and Edge show an install icon in the address bar.

Without a connection you can read, search, write and add images. The page shows how many changes
wait to be sent, and sends them when the server is reachable again and noteep is open. Large images
are available offline once you have opened their note, the others only as thumbnails. Settings,
older versions, deciding conflicts and import need the server.

Changes show on your other open devices within about a second. Edits of one note from two devices are merged by lines. When both changed the same line, the note
gets a marked conflict and you choose which version to keep, nothing is thrown away.

Signing out removes the notes from the browser. _Sign out others_ in Settings does the same on your
other devices as soon as they connect, for example on a lost phone. Changes that were never sent
stay in that browser until you sign in there again.

## Users

Nobody can register on their own. The administrator adds people in Settings and gives each of them a
temporary password, which has to be changed at the first sign-in. Everyone sees only their own notes,
but the person who runs the server can read the files of all users.

In Settings the administrator can also reset a password, turn off 2FA for someone who lost their
phone and backup codes, and delete an account. Files of a deleted user are not lost, they move to
`data/deleted/<user id>/`. Remove that folder by hand when nobody needs it.

Two-factor sign-in (2FA) is optional and each user turns it on in Settings. It works with any
authenticator app that supports TOTP, such as Google Authenticator, Aegis or 1Password. The clock of
the server has to be right, codes change every 30 seconds.

## Import from Google Keep

1. Open <https://takeout.google.com>, deselect everything, select only Keep and choose the ZIP format.
2. When the export is ready, download it. A large one comes in several files.
3. In noteep open Settings, choose the ZIP (all its files at once) and keep the page open until the
   import is finished.

Text with bold and italic, checklists, labels, colors, pinned and archived notes, images and both dates
are imported. Notes in the trash are skipped. What cannot be imported, for example voice recordings,
is listed at the end. The same export can be imported again: notes that are already here are skipped,
only images that were missing the first time are added to notes you have not edited since.

## Export

Settings offer a ZIP with all your notes as Markdown files and with their images. Notes in the trash
and older versions are not in it. For a backup of the whole server copy the `data` folder, see below.

## Your data

```
data/
  app.db                          accounts, sessions, 2FA, names of colors, labels, icons and layout
  app.backup.db                   safe copy of app.db, refreshed daily
  secret.key                      key to the 2FA secrets in app.db
  deleted/<user id>/              files of deleted users
  users/<user id>/
    notes/<note id>.md            notes
    history/<note id>/<time>.md   older versions
    attachments/<note id>/        images of the note and their thumbnails
```

You can edit the `.md` files by hand. Do not delete them, though: a device that has the note would
take it for lost and send it back. Delete notes in the app. Restart noteep after an edit, notes are
read at startup:

```bash
docker compose restart
```

Images are stored as WebP, at most 2560 px on the longer side, with their EXIF data, which can include
the place where a photo was taken. The original file is not kept, so noteep does not replace a photo
archive. JPEG, PNG, WebP and GIF up to 20 MB are accepted. HEIC is not, but an iPhone converts its
photos by itself when you use the image button.

Notes in the trash are deleted for good after 30 days, with their images and history.

Notes are **not encrypted** on the disk. Anyone with access to the server or to a backup can read
them.

### Backup

Copy the whole `data` folder, it can be done while noteep is running. Nothing else is needed, only
`docker-compose.yml` if you have changed it. The folder includes `secret.key`:
without it nobody with 2FA can sign in until their 2FA is turned off. Keep the copy **on another
machine**: noteep protects your notes from its own mistakes, not from a broken disk.

### Restore

Stop noteep, put the `data` folder back and start it again:

```bash
docker compose down
```

```bash
docker compose up -d
```

Devices that have newer versions of notes than the backup send them back by themselves when they
connect.

If noteep refuses to start because `app.db` is missing, or the restored `app.db` is damaged, use the
safe copy, which is at most a day older than the backup:

```bash
sudo cp data/app.backup.db data/app.db
```

Without either file the accounts are gone, but the notes are not. Move `data/users` away, start
noteep, create the account again, stop noteep and move the contents of the old user folder into the
new one.

## Forgotten password

```bash
docker compose exec noteep reset-password <username>
```

It prints a new password, turns off 2FA and signs out all devices.

## Development

Node.js 26 is required. The app runs on <http://localhost:5173>, the server on port 8091.

```bash
npm install && npm run dev
```

```bash
npm run check && npm test && npm run test:e2e
```

### Translations

Each language is one file in `locales/`, named by its code. To add one, translate the values of
`en.json`, nothing else has to be changed. Where a number needs more plurals, write them as in
`cs.json`. Corrections are welcome.

### Release

Change `version` in `package.json` on the `main` branch, for example from `0.3.0` to `0.4.0`. GitHub then
runs the tests and publishes the image with that number and as `latest`. Without a new number nothing
is published.

## License

[AGPL-3.0](LICENSE). If you run a modified version for others, you have to offer them its source
code.
