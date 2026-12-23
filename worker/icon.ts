export const ICON_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Chuhai Data Engine">
  <rect width="64" height="64" rx="14" fill="#0F6E6B"/>
  <rect x="15" y="13" width="34" height="11" rx="3" fill="#FFFFFF"/>
  <rect x="15" y="27" width="34" height="11" rx="3" fill="#D7F3F1"/>
  <rect x="15" y="41" width="34" height="11" rx="3" fill="#FFFFFF"/>
  <circle cx="22" cy="18.5" r="2" fill="#0F6E6B"/>
  <circle cx="22" cy="32.5" r="2" fill="#0F6E6B"/>
  <circle cx="22" cy="46.5" r="2" fill="#0F6E6B"/>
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
