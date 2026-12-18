import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { api, ApiError } from '../lib/api'

interface EditorOptions<TForm, TDoc> {
  /** Collection endpoint such as `/quotes`. */
  path: string
  /** Where the list lives in the app, such as `/quotes`. */
  route: string
  id: number | undefined
  empty: () => TForm
  fromServer: (doc: TDoc) => TForm
  toPayload: (form: TForm) => unknown
}

/**
 * Load, edit and save one record. `empty`, `fromServer` and `toPayload` must be stable (declare them at module level). Server field errors (`lines.1.weight`) come back as a map the form shows next to
 * the fields; after the first save of a new record the page moves to its own address.
 */
export function useEditor<TForm, TDoc extends { id: number }>({ path, route, id, empty, fromServer, toPayload }: EditorOptions<TForm, TDoc>) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<TForm>(empty)
  const [doc, setDoc] = useState<TDoc | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (id === undefined) return
    const controller = new AbortController()
    api
      .get<TDoc>(`${path}/${id}`, undefined, controller.signal)
      .then((loaded) => {
        setDoc(loaded)
        setForm(fromServer(loaded))
        setError(null)
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError) setError(caught)
      })
    return () => controller.abort()
  }, [id, path, fromServer])

  // Loading until the record asked for is here (or the request failed). A new record has nothing to load.
  const loading = id !== undefined && doc?.id !== id && error === null

  const patch = useCallback((changes: Partial<TForm>) => {
    setForm((current) => ({ ...current, ...changes }))
    setSaved(false)
  }, [])

  const save = useCallback(async (): Promise<TDoc | undefined> => {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      const result =
        id === undefined
          ? await api.post<TDoc>(path, toPayload(form))
          : await api.put<TDoc>(`${path}/${id}`, toPayload(form))
      setDoc(result)
      setForm(fromServer(result))
      setSaved(true)
      await queryClient.invalidateQueries({ queryKey: ['page'] })
      await queryClient.invalidateQueries({ queryKey: ['options'] })
      if (id === undefined) navigate(`${route}/${result.id}`, { replace: true, state: { justCreated: true } })
      return result
    } catch (caught) {
      if (caught instanceof ApiError) setError(caught)
      else throw caught
      return undefined
    } finally {
      setSaving(false)
    }
  }, [id, path, route, form, toPayload, fromServer, navigate, queryClient])

  /** Replace the stored record (after a cancel, for example) without going through the form. */
  const adopt = useCallback((next: TDoc) => {
    setDoc(next)
    setForm(fromServer(next))
  }, [fromServer])

  return { form, patch, setForm, doc, loading, saving, error, fieldErrors: error?.fieldMessages ?? {}, saved, save, adopt, isNew: id === undefined }
}
