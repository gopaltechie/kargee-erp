import { Link } from 'react-router'

export function NotFound() {
  return (
    <div className="card">
      <h1>Page not found</h1>
      <p className="muted" style={{ margin: '0.5rem 0 1rem' }}>There is nothing at this address.</p>
      <Link className="btn" to="/">Go to the dashboard</Link>
    </div>
  )
}
