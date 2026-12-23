type Level = 'info' | 'warn' | 'error'

// Never pass note content, passwords or tokens here.
const write = (level: Level, message: string, error?: unknown) => {
  const line = `${new Date().toISOString()} ${level} ${message}`
  if (error === undefined) console[level](line)
  else console[level](line, error)
}

export const log = {
  info: (message: string) => write('info', message),
  warn: (message: string, error?: unknown) => write('warn', message, error),
  error: (message: string, error?: unknown) => write('error', message, error),
}
