import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { clearTokens } from '../lib/api'
import { server } from './server'

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterAll(() => server.close())

afterEach(() => {
  server.resetHandlers()
  cleanup()
  clearTokens()
  window.sessionStorage.clear()
  window.localStorage.clear()
})
