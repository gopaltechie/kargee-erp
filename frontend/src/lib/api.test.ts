import { http, HttpResponse } from 'msw'
import { describe, expect, it, vi } from 'vitest'
import { server } from '../test/server'
import { api, ApiError, setSessionEndedHandler } from './api'

const BASE = 'http://api.test/v1'

describe('api client', () => {
  it('refreshes once on a 401 and retries the request with the new token', async () => {
    window.sessionStorage.setItem('kargee.refresh', 'r1')
    const seen: Array<string | null> = []
    server.use(
      http.post(`${BASE}/auth/refresh`, () => HttpResponse.json({ accessToken: 'fresh', refreshToken: 'r2' })),
      http.get(`${BASE}/customers`, ({ request }) => {
        const header = request.headers.get('authorization')
        seen.push(header)
        return header === 'Bearer fresh' ? HttpResponse.json({ items: [] }) : new HttpResponse(null, { status: 401 })
      }),
    )
    await expect(api.get('/customers')).resolves.toEqual({ items: [] })
    expect(seen).toEqual([null, 'Bearer fresh'])
    expect(window.sessionStorage.getItem('kargee.refresh')).toBe('r2')
  })

  it('ends the session when the refresh fails', async () => {
    window.sessionStorage.setItem('kargee.refresh', 'spent')
    const ended = vi.fn()
    setSessionEndedHandler(ended)
    server.use(
      http.post(`${BASE}/auth/refresh`, () => new HttpResponse(null, { status: 401 })),
      http.get(`${BASE}/customers`, () => new HttpResponse(null, { status: 401 })),
    )
    await expect(api.get('/customers')).rejects.toBeInstanceOf(ApiError)
    expect(ended).toHaveBeenCalledOnce()
    expect(window.sessionStorage.getItem('kargee.refresh')).toBeNull()
    setSessionEndedHandler(null)
  })

  it('maps problem details to field messages', async () => {
    server.use(
      http.post(`${BASE}/quotes`, () =>
        HttpResponse.json(
          { status: 422, code: 'VALIDATION', detail: 'Validation failed', errors: [{ field: 'lines.1.weight', message: 'must be greater than zero' }, { field: 'lines.1.weight', message: 'second' }] },
          { status: 422 },
        ),
      ),
    )
    const error = await api.post('/quotes', {}).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(422)
    expect((error as ApiError).fieldMessages).toEqual({ 'lines.1.weight': 'must be greater than zero' })
  })

  it('reports an unreachable server in plain words', async () => {
    server.use(http.get(`${BASE}/health`, () => HttpResponse.error()))
    await expect(api.get('/health')).rejects.toMatchObject({ code: 'NETWORK' })
  })
})
