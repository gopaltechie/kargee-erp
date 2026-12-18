import { http, HttpResponse } from 'msw'
import { API } from './render'
import { server } from './server'

const page = (items: unknown[]) => HttpResponse.json({ items, total: items.length, page: 1, pageSize: 200 })

/** The dropdown data every document form loads: companies, customers, suppliers, machines and lookup lists. */
export function useMasterData(): void {
  server.use(
    http.get(`${API}/companies`, () => page([{ id: 1, name: 'Kargee Knits' }])),
    http.get(`${API}/customers`, () => page([{ id: 7, name: 'Acme Garments' }])),
    http.get(`${API}/suppliers`, () => page([{ id: 3, name: 'Yarn Traders' }])),
    http.get(`${API}/machines`, () => page([{ id: 2, name: 'Machine 2' }])),
    http.get(`${API}/lookups/:kind`, () => HttpResponse.json([{ id: 11, name: '6006' }])),
  )
}
