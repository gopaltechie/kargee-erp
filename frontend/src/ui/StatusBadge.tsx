import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'

export type Tone = 'ok' | 'warn' | 'danger' | 'neutral'

const VARIANT = { ok: 'success', warn: 'warning', danger: 'danger', neutral: 'secondary' } as const

/** A small coloured status label. The text always says the status; colour is never the only signal. */
export function StatusBadge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <Badge variant={VARIANT[tone]}>{children}</Badge>
}
