import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest'
import { clearTokens } from '../lib/api'
import { server } from './server'
import { mockResizeObserver, mockViewport } from './viewport'

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterAll(() => server.close())

beforeEach(() => {
  mockViewport('desktop')
  mockResizeObserver()
})

afterEach(() => {
  server.resetHandlers()
  cleanup()
  clearTokens()
  window.sessionStorage.clear()
  window.localStorage.clear()
})
