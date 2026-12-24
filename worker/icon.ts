export const ICON_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Chuhai Data Engine">
  <rect width="64" height="64" rx="14" fill="#0F6E6B"/>
  <rect x="13" y="12" width="30" height="10" rx="3" fill="#FFFFFF"/>
  <rect x="13" y="27" width="30" height="10" rx="3" fill="#D7F3F1"/>
  <rect x="13" y="42" width="30" height="10" rx="3" fill="#FFFFFF"/>
  <circle cx="19.5" cy="17" r="1.8" fill="#0F6E6B"/>
  <circle cx="19.5" cy="32" r="1.8" fill="#0F6E6B"/>
  <circle cx="19.5" cy="47" r="1.8" fill="#0F6E6B"/>
  <circle cx="49" cy="32" r="7.5" fill="#FFFFFF"/>
  <circle cx="49" cy="32" r="3" fill="#0F6E6B"/>
  <rect x="43.8" y="30.7" width="3.4" height="2.6" rx="1.3" fill="#FFFFFF"/>
</svg>
`

export function iconResponse() {
  return new Response(ICON_SVG, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  })
}

export function mcpIcons(origin: string) {
  return [
    {
      src: `${origin}/favicon.svg`,
      mimeType: 'image/svg+xml',
      sizes: ['any'],
    },
  ]
}
