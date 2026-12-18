import { Link } from 'react-router'
import { Card } from '@/components/ui/card'

/** A headline figure: label above, value below. Becomes a link when `to` is given. */
export function Tile({ label, value, to }: { label: string; value: string | number; to?: string }) {
  const body = (
    <>
      <span className="block text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
      <span className="mt-1 block text-2xl font-semibold tabular-nums">{value}</span>
    </>
  )
  if (to) {
    return (
      <Card className="gap-0 rounded-md border-l-4 border-l-primary p-3.5 shadow-xs transition-colors hover:bg-primary-soft/50">
        <Link to={to} className="text-card-foreground no-underline">
          {body}
        </Link>
      </Card>
    )
  }
  return <Card className="gap-0 rounded-md border-l-4 border-l-primary p-3.5 shadow-xs">{body}</Card>
}
