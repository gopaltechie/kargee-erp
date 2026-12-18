import type { ComponentProps, ReactNode } from 'react'
import { cn } from 'cn'
import { Card, CardContent } from '@/components/ui/card'

interface PanelProps extends Omit<ComponentProps<typeof Card>, 'title'> {
  /** A section heading shown in a header bar above the content. */
  title?: ReactNode
}

/** A bordered section of a page: a shadcn Card with a quiet header bar. Consecutive panels are spaced apart. */
export function Panel({ title, className, children, ...props }: PanelProps) {
  return (
    <Card className={cn('gap-0 overflow-hidden rounded-md py-0 shadow-xs [&+&]:mt-4 print:border-neutral-400 print:shadow-none', className)} {...props}>
      {title ? (
        <div className="border-b bg-muted/60 px-4 py-2">
          <h2>{title}</h2>
        </div>
      ) : null}
      <CardContent className="px-4 py-4">{children}</CardContent>
    </Card>
  )
}
