import { expect, test as base, type Page } from '@playwright/test'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const PASSWORD = 'correct horse battery'

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address() as { port: number }
      server.close(() => resolve(port))
    })
  })

/** A real server with its own data folder. It can be stopped and started again. */
export class App {
  readonly dataDir: string
  readonly url: string
  readonly #port: number
  #process: ChildProcess | undefined

  constructor(dataDir: string, port: number) {
    this.dataDir = dataDir
    this.#port = port
    this.url = `http://localhost:${port}`
  }

  async start() {
    this.#process = spawn(process.execPath, ['server/main.ts'], {
      env: { ...process.env, PORT: String(this.#port), DATA_DIR: this.dataDir },
      stdio: 'ignore',
    })
    await expect
      .poll(
        () =>
          fetch(`${this.url}/healthz`).then(
            (r) => r.ok,
            () => false,
          ),
        { timeout: 10_000 },
      )
      .toBe(true)
  }

  async stop() {
    const running = this.#process
    if (!running || running.exitCode !== null) return
    const exited = new Promise<number | null>((resolve) => running.once('exit', resolve))
    running.kill('SIGTERM')
    expect(await exited).toBe(0)
  }

  async #notesDir() {
    const [user] = await readdir(join(this.dataDir, 'users'))
    return join(this.dataDir, 'users', user!, 'notes')
  }

  /** Contents of all note files by path. */
  async files(): Promise<Map<string, string>> {
    const dir = await this.#notesDir().catch(() => null)
    const all = dir ? await readdir(dir).catch(() => []) : []
    const names = all.filter((name) => name.endsWith('.md'))
    return new Map(
      await Promise.all(
        names.map(async (name) => {
          const path = join(dir!, name)
          return [path, await readFile(path, 'utf8')] as const
        }),
      ),
    )
  }

  /** Text below the frontmatter of the only note. */
  async onlyBody(): Promise<string> {
    const files = [...(await this.files()).values()]
    return files.length === 1 ? files[0]!.replace(/^---\n[\s\S]*?\n---\n\n/, '') : ''
  }

  async editOnlyFile(edit: (source: string) => string) {
    const [[path, source] = []] = [...(await this.files())]
    await writeFile(path!, edit(source!))
  }
}

export const test = base.extend<{ app: App; problems: string[] }>({
  app: async ({}, use) => {
    const dataDir = await mkdtemp(join(tmpdir(), 'noteep-e2e-'))
    const app = new App(dataDir, await freePort())
    await app.start()
    await use(app)
    await app.stop()
    await rm(dataDir, { recursive: true, force: true })
  },
  // Every test fails on a script error or a violation of the Content-Security-Policy.
  problems: [
    async ({ page }, use) => {
      const problems: string[] = []
      page.on('pageerror', (error) => problems.push(error.message))
      page.on('console', (message) => {
        const text = message.text()
        if (message.type() === 'error' && !text.startsWith('Failed to load resource')) {
          problems.push(text)
        }
      })
      await use(problems)
      expect(problems).toEqual([])
    },
    { auto: true },
  ],
})

export const setup = async (page: Page, app: App) => {
  await page.goto(app.url)
  await page.getByLabel('Username').fill('admin')
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByLabel('Password again').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('button', { name: 'Take a note…' })).toBeVisible()
}

export const signIn = async (page: Page, username = 'admin', password = PASSWORD) => {
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

export const editor = (page: Page) => page.getByRole('dialog').locator('.ProseMirror')
export const close = (page: Page) =>
  page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()
/** The server has confirmed every change. Until then a draft is kept in the browser. */
export const saved = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(() =>
        Object.keys(localStorage).filter((key) => key.startsWith('noteep:draft')),
      ),
    )
    .toEqual([])

export { expect }

/** Opens the settings, on one of their tabs. */
export const openSettings = async (page: Page, tab: 'General' | 'Account' | 'Data' | 'Users') => {
  await page.getByRole('link', { name: 'Settings' }).click()
  await page.getByRole('link', { name: tab, exact: true }).click()
}
