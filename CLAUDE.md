# noteep

Self-hosted notes, one Markdown file per note. The full specification is in [SPEC.md](SPEC.md)
(Czech). Work goes phase by phase, see "Fáze vývoje" there. What is not in the specification is not
built, not even as a stub.

## Commands

- `npm run dev`: Vite on 5173, API on 8091, data in `./data`
- `npm run check`: types, including Svelte files
- `npm test`: unit and API tests (Vitest)
- `npm run test:e2e`: builds the app and runs Playwright against a real server
- `npm run format`: Prettier
- `docker build -t ghcr.io/mpu3000/noteep:latest . && docker compose up -d`
- `.github/workflows/image.yml` runs all tests after a change of `main` and, when `package.json` has a new
  version, publishes the image for `docker compose pull`. A published number is never overwritten, so a
  change that should reach users raises it (`npm version <number> --no-git-tag-version`). The `Dockerfile` builds for both processors without emulation, so nothing of the
  target may run in it

Node 26 runs the TypeScript in `server/` directly, there is no build step. Use only erasable syntax
and imports with the `.ts` extension.

## Structure

- `shared/`: types and rules used on both sides
- `server/notes/`: `format.ts` (file format), `store.ts` (all file access), `service.ts` (rules for
  edits), `merge.ts` (three-way merge by lines), `history.ts`, `changes.ts` and
  `live-routes.ts` (tell open pages that something has changed), `looks.ts` (names of colors, labels
  without a note, icons of labels, preferences of a user), `routes.ts`
- `server/attachments/`: images, their files and conversion. `server/cleanup.ts`: daily cleanup
- `server/auth/`: `routes.ts` (sign-in), `account-routes.ts` (own account), `user-routes.ts` (admin),
  `check-password.ts` (asks a signed-in user again), `two-factor.ts`, `totp.ts`, `secret-key.ts`
  (`/data/secret.key`)
- `server/http/`, `server/db/`, `server/cli/`
- `vite.config.ts` also makes compressed copies of the files, the server only sends them
- `web/icon.svg` is the source of the PNG icons in `web/public/` and is not sent to browsers. The icon for
  iPhones is put into the page by `vite.config.ts`
- `web/src/store/`: `notes.svelte.ts` (notes in the browser, saving, sync), `draft-storage.ts`
  (unsent edits in localStorage), `local-copy.ts` (notes and images in IndexedDB and Cache API),
  `last-user.ts` (who to open the app for when offline)
- `web/src/service-worker.ts`: the app and images without a connection. Only in the build, not in dev
- `web/src/editor/markdown.ts`: Markdown converter. `images.ts`: images in the editor.
  `tasks.ts`: checklists on cards
- `web/src/editor/checklist-item.ts` (its element with a box and a handle), `checklist-drag.ts`
  (moving), `checklist-sink.ts` (checked ones go to the end). `web/src/preview.ts`: how much of a note
  a card shows
- `web/src/import/`: `takeout.svelte.ts` (ZIP and the import), `keep.ts` (Keep note to Markdown),
  `stable-id.ts` (the same source always gets the same id). `server/export.ts`: ZIP with notes
- `web/src/search.ts`: search. `diff.ts`: comparison of both sides of a conflict
- `web/src/views/Notes.svelte` draws cards in batches as the page is scrolled and
  reserves space for the others (`estimateHeight` in `preview.ts`). `web/src/masonry.ts`:
  layout of cards. `reorder.ts`: dragging of pinned ones. `swipe.ts`: menu on a
  phone and cards pulled to the left. `long-press.ts`: selection by a finger. `pull-down.ts`: closing of a window by a finger. `finger.ts`: its position and speed for both. `pinch.ts`: zoom of an image. `keyboard.svelte.ts`: the part of the page above a keyboard. `move-notes.ts`: archive
  and trash with undo
- `web/src/views/Settings.svelte`: tabs of settings, each is a part of the view in the address
- `web/src/glide.ts` (cards and the open note), `strike.ts`, `motion.ts`: animations
- `web/src/route.svelte.ts`: current view, open note and layers in the address and history
- `web/public/theme.js`: theme and the color of the app before the first paint, `settings.svelte.ts`
  calls it too. `accent.ts`: readable shades from the color chosen by the user
- `locales/`: all UI texts, one file for a language. `web/src/i18n.ts` loads only the language in use
- `e2e/app.ts`: starts and stops a real server for each test

## Rules that protect data

- Files are the source of truth. The server mirrors them in memory and reads the file again before
  every write.
- Write notes only through `NoteStore.write` (temporary file, fsync, rename). The previous text goes
  to history first.
- Opening a note never saves it. Markdown the editor does not know stays as plain text. Anything the
  editor newly supports goes to `markdown.ts` and its random tests first.
- In the browser every edit is a draft until the server confirms it. Never drop a draft for any
  other reason.
- An edit based on an old version is refused by `baseHash`. The client then sends the text it started
  from and the server merges both. Lines changed on both sides make a conflict: the other version goes
  to `history/<id>/conflict-<time>.md` and only the user decides. `notes.test.ts` in the browser store
  checks with random edits that no word is lost or doubled.
- Everything that `sync` returns has to call `changes.notify`, or other devices see it a minute later.
- Notes the server has lost (missing or older, not in `deleted`) are sent back by the clients.

- A note is deleted for good only from the trash. The server then lists it in `deleted`, so that a client
  never takes a note that is merely missing for a deleted one.
- Restoring an older version always puts the replaced text to history first.
- An image is deleted only when no note, damaged file or older version mentions it.

## Rules that protect users

- Requests carry the id of the user whose data the page shows (`USER_HEADER`). A store that was stopped
  sends nothing. Otherwise notes of two people on one browser could mix.
- Signing out removes everything from the browser. Remote sign-out removes the copy of notes, but keeps
  what was not sent yet.
- File paths are built only from ids checked by `isId`.
- Every check of a password or a 2FA code goes through the one shared `LoginLimiter`. A device where the
  user has signed in before (`known_devices`) counts only its own failures, so that others cannot lock
  the user out. It never replaces a password or a code.
- Resetting a password, turning 2FA off and deleting an account of someone else ask for the password of
  the admin.
- No text of a note may block the server. Regular expressions and comparisons of lines need a limit.
- `docker-compose.yml` stays as plain as in other self-hosted apps. Protection of the container belongs to
  the image: the app runs as `node`, cannot change its own files and there are no setuid programs.
- A change of the password or 2FA asks for the current password, signs out other devices and cancels
  trusted ones. Turning 2FA off needs a code as well. An account with a temporary password can only change it.
- Files of a deleted user move to `/data/deleted/`, they are never removed.
- Notes are rendered from parsed nodes, never with `{@html}`.
- The Content-Security-Policy stays strict: no inline scripts or styles, nothing from other domains.
  The end-to-end tests fail on any violation.
- The server makes no outgoing requests. Never log note content, passwords, tokens or usernames from
  failed sign-ins.

## UI

- Colors come from `tokens.css`, each for light and dark. Text on every note color needs a contrast of
  at least 4.5.
- One system font. No decorative dots, gradients or other ornaments.
- Everything that opens above the page registers `route.layer()`, so that the back button closes only it.
- Animations take at most 200 ms, nothing waits for them and they are off with reduced motion, which the
  end-to-end tests use.
- Questions go through `confirmation.ask()`, never through `confirm()` or `alert()` of the browser.
- Texts go through `t()` and `locales/en.json`. A new or changed text is translated in all files there, which
  `locales.test.ts` checks. Translations are longer than English, so look at a narrow phone in German too.
  A count is always called `{count}`, languages with more plurals have `few` and `other`.
- The code, comments and UI are in English.
