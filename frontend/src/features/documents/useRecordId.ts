import { useParams } from 'react-router'

/** `/quotes/new` has no id; `/quotes/12` does. */
export function useRecordId(): number | undefined {
  const { id } = useParams()
  return id && id !== 'new' ? Number(id) : undefined
}
