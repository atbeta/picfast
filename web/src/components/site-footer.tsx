import { useQuery } from '@tanstack/react-query'

import { getVersionInfo, type SiteConfig } from '@/lib/site-config'

const GITHUB_URL = 'https://github.com/atbeta/picfast'

export function SiteFooter({ config }: { config: SiteConfig }) {
  const { data: version } = useQuery({
    queryKey: ['version-info'],
    queryFn: getVersionInfo,
    staleTime: 5 * 60_000,
  })

  const githubURL = version?.github_url || GITHUB_URL

  const structuredItems = config.interface_config?.footer_links ?? []
  const footerItems = (structuredItems.length > 0
    ? structuredItems
    : [
        { label: config.footer_text_1, url: config.footer_link_1 },
        { label: config.footer_text_2, url: config.footer_link_2 },
      ]
  ).filter(item => item.label && item.label.trim() !== '')
  const copyright = config.interface_config?.copyright_text?.trim()

  return (
    <footer className="relative z-10 mx-auto w-full max-w-[1360px] px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] text-xs text-muted-foreground md:px-6">
      <div className="flex flex-col gap-2 border-t border-border/40 pt-4">
        {footerItems.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-3">
            {footerItems.map((item, index) =>
              item.url && item.url.trim() !== '' ? (
                <a
                  key={`${item.label}-${index}`}
                  href={item.url}
                  target={/^https?:\/\//.test(item.url) ? '_blank' : undefined}
                  rel="noreferrer"
                  className="transition-colors hover:text-foreground"
                >
                  {item.label}
                </a>
              ) : (
                <span key={`${item.label}-${index}`}>{item.label}</span>
              ),
            )}
          </div>
        )}
        {copyright ? <span className="text-center">{copyright}</span> : null}
        {config.show_powered_by && (
          <span className="whitespace-nowrap text-center">
            Powered by{' '}
            <a href={githubURL} target="_blank" rel="noreferrer" className="transition-colors hover:text-foreground">
              PicFast
            </a>
            {version?.version ? ` ${version.version}` : ''}
          </span>
        )}
      </div>
    </footer>
  )
}
