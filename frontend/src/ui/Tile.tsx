import { Link } from 'react-router'
import { Card } from '@/components/ui/card'

/** A headline figure: label above, value below. Becomes a link when `to` is given. */
export function Tile({ label, value, to }: { label: string; value: string | number; to?: string }) {
  const body = (
    <>
      <span className="block text-sm font-semibold text-muted-foreground">{label}</span>
      <span className="mt-1 block text-2xl font-extrabold tabular-nums">{value}</span>
    </>
  )
  if (to) {
    return (
      <Card className="gap-0 p-4 transition-colors hover:border-primary">
        <Link to={to} className="text-card-foreground no-underline">
          {body}
        </Link>
      </Card>
    )
  }
  return <Card className="gap-0 p-4">{body}</Card>
}
