import { resolveBrand, type BrandConfig } from '@/lib/brand'
import { useTheme } from '@/lib/theme'

interface SiteBrandProps {
  config: BrandConfig
  imageClassName?: string
  nameClassName?: string
}

export function SiteBrand({ config, imageClassName = '', nameClassName = '' }: SiteBrandProps) {
  const { resolvedTheme } = useTheme()
  const brand = resolveBrand(config, resolvedTheme)

  return (
    <>
      <img
        src={brand.logo}
        alt={brand.alt}
        className={`pf-site-logo ${imageClassName}`}
        onError={(event) => {
          if (event.currentTarget.src.endsWith('/favicon-default.svg')) return
          event.currentTarget.src = '/favicon-default.svg'
        }}
      />
      {brand.showName ? <span className={nameClassName}>{brand.name}</span> : null}
    </>
  )
}
