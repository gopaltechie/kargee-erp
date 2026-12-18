import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type Query } from '../lib/api'

export interface Page<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface LookupOption {
  id: number
  name: string
}

export const LOOKUP_KINDS = [
  { kind: 'style', label: 'Style' },
  { kind: 'count', label: 'Count' },
  { kind: 'color', label: 'Colour' },
  { kind: 'dia', label: 'Dia' },
  { kind: 'gsm', label: 'GSM' },
  { kind: 'hsn', label: 'HSN / SAC' },
  { kind: 'particulars', label: 'Particulars' },
  { kind: 'prepared_by', label: 'Prepared by' },
] as const

export type LookupKind = (typeof LOOKUP_KINDS)[number]['kind']

/** One page of a list endpoint. The previous page stays on screen while the next one loads. */
export function usePage<T>(path: string, params: Query, enabled = true) {
  return useQuery({
    queryKey: ['page', path, params],
    queryFn: ({ signal }) => api.get<Page<T>>(path, params, signal),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useRecord<T>(path: string, id: number | undefined) {
  return useQuery({
    queryKey: ['record', path, id],
    queryFn: ({ signal }) => api.get<T>(`${path}/${id}`, undefined, signal),
    enabled: id !== undefined,
  })
}

export function useLookup(kind: LookupKind) {
  return useQuery({
    queryKey: ['lookup', kind],
    queryFn: ({ signal }) => api.get<LookupOption[]>(`/lookups/${kind}`, undefined, signal),
    staleTime: 60_000,
  })
}

export function useAddLookup(kind: LookupKind) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (name: string) => api.post<LookupOption>(`/lookups/${kind}`, { name }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['lookup', kind] }),
  })
}

/** All rows of a small master (up to 200) as select options. */
export function useEntityOptions(path: string, nameKey = 'name') {
  return useQuery({
    queryKey: ['options', path],
    queryFn: async ({ signal }) => {
      const page = await api.get<Page<Record<string, unknown>>>(path, { pageSize: 200 }, signal)
      return page.items.map((item) => ({ value: String(item.id), label: String(item[nameKey] ?? item.id) }))
    },
    staleTime: 30_000,
  })
}

export function useRemove(path: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => api.delete(`${path}/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['page', path] }),
  })
}
