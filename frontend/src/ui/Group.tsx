import type { ReactNode } from 'react'
import { cn } from 'cn'

/** A bordered fieldset with a legend, for a set of related checkboxes or options. */
export function Group({ legend, children, className, disabled }: { legend: string; children: ReactNode; className?: string; disabled?: boolean }) {
  return (
    <fieldset disabled={disabled} className={cn('min-w-0 rounded-lg border p-3', className)}>
      <legend className="px-1 font-bold">{legend}</legend>
      {children}
    </fieldset>
  )
}
