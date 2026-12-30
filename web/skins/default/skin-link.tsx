import { Link, type LinkProps } from 'react-router-dom'
import { getKit } from './kit-types'

// Keep the upload queue mounted between default pages. Only cross-skin links need Go to dispatch again.
export function SkinLink({ to, ...props }: LinkProps & { to: string }) {
  const segment = to.split(/[/?#]/)[1]
  const route = segment === 'images' ? 'image' : segment || 'home'
  return <Link {...props} to={to} reloadDocument={getKit().boot.external_routes?.includes(route)} />
}
