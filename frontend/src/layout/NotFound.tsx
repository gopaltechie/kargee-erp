import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Panel } from '../ui/Panel'

export function NotFound() {
  return (
    <Panel>
      <h1>Page not found</h1>
      <p className="my-2 text-muted-foreground">There is nothing at this address.</p>
      <Button asChild variant="outline">
        <Link to="/">Go to the dashboard</Link>
      </Button>
    </Panel>
  )
}
