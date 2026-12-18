/**
 * The only place that talks HTTP. The access token lives in memory; the refresh token is kept in sessionStorage so a
 * page reload does not sign the user out (it is cleared when the tab closes). A 401 triggers one refresh and one retry.
 */
export interface FieldError {
  field: string
  message: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly errors: FieldError[]
  readonly traceId?: string

  constructor(status: number, code: string, message: string, errors: FieldError[] = [], traceId?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.errors = errors
    this.traceId = traceId
  }

  /** `errors` as a map from field path (`lines.0.weight`) to the first message for it. */
  get fieldMessages(): Record<string, string> {
    const map: Record<string, string> = {}
    for (const error of this.errors) map[error.field] ??= error.message
    return map
  }
}

const BASE_URL: string = import.meta.env.VITE_API_URL ?? '/v1'
const REFRESH_KEY = 'kargee.refresh'

let accessToken: string | null = null
let refreshing: Promise<boolean> | null = null
let onSessionEnded: (() => void) | null = null

export function setSessionEndedHandler(handler: (() => void) | null): void {
  onSessionEnded = handler
}

const storage = (): Storage | null => {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}

interface TokenPair {
  accessToken: string
  refreshToken: string
}

function keepTokens(pair: TokenPair): void {
  accessToken = pair.accessToken
  storage()?.setItem(REFRESH_KEY, pair.refreshToken)
}

export function clearTokens(): void {
  accessToken = null
  storage()?.removeItem(REFRESH_KEY)
}

export const hasStoredSession = (): boolean => Boolean(storage()?.getItem(REFRESH_KEY))

export type Query = Record<string, string | number | boolean | null | undefined | Array<string | number>>

export function withQuery(path: string, query?: Query): string {
  if (!query) return path
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue
    params.set(key, Array.isArray(value) ? value.join(',') : String(value))
  }
  const text = params.toString()
  return text ? `${path}?${text}` : path
}

async function parseProblem(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { code?: string; detail?: string; title?: string; errors?: FieldError[]; traceId?: string }
    return new ApiError(response.status, body.code ?? 'ERROR', body.detail ?? body.title ?? response.statusText, body.errors ?? [], body.traceId)
  } catch {
    return new ApiError(response.status, 'ERROR', response.statusText || 'Request failed')
  }
}

async function send(method: string, path: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  try {
    return await fetch(`${BASE_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check your connection and try again.')
  }
}

/** Spends the stored refresh token. Concurrent callers share one attempt. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    const token = storage()?.getItem(REFRESH_KEY)
    if (!token) return false
    const response = await send('POST', '/auth/refresh', { refreshToken: token }).catch(() => null)
    if (!response?.ok) {
      if (response && response.status < 500) clearTokens()
      return false
    }
    keepTokens((await response.json()) as TokenPair)
    return true
  })().finally(() => {
    refreshing = null
  })
  return refreshing
}

export async function request<T>(method: string, path: string, options: { body?: unknown; query?: Query; signal?: AbortSignal } = {}): Promise<T> {
  const url = withQuery(path, options.query)
  let response = await send(method, url, options.body, options.signal)
  if (response.status === 401 && !path.startsWith('/auth/')) {
    if (await refreshSession()) {
      response = await send(method, url, options.body, options.signal)
    } else {
      clearTokens()
      onSessionEnded?.()
    }
  }
  if (!response.ok) throw await parseProblem(response)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export const api = {
  get: <T>(path: string, query?: Query, signal?: AbortSignal) => request<T>('GET', path, { query, signal }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, { body }),
  delete: (path: string) => request<void>('DELETE', path),
}

export async function signIn(username: string, password: string): Promise<void> {
  const response = await send('POST', '/auth/login', { username, password })
  if (!response.ok) throw await parseProblem(response)
  keepTokens((await response.json()) as TokenPair)
}

export async function signOut(): Promise<void> {
  const token = storage()?.getItem(REFRESH_KEY)
  try {
    if (token) await send('POST', '/auth/logout', { refreshToken: token })
  } finally {
    clearTokens()
  }
}
