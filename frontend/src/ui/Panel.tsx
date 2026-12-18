import type { ComponentProps } from 'react'
import { cn } from 'cn'
import { Card, CardContent } from '@/components/ui/card'

/** A bordered section of a page: a shadcn Card with compact padding. Consecutive panels are spaced apart. */
export function Panel({ className, children, ...props }: ComponentProps<typeof Card>) {
  return (
    <Card className={cn('gap-0 py-4 [&+&]:mt-4 print:border-neutral-400 print:shadow-none', className)} {...props}>
      <CardContent className="px-4">{children}</CardContent>
    </Card>
  )
}
