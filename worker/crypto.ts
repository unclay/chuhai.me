function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function randomId(prefix = ''): string {
  return `${prefix}${crypto.randomUUID()}`
}

export function requestId(): string {
  return `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`
}

export function generateProjectToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `ch_${toHex(bytes.buffer as ArrayBuffer)}`
}

export function tokenPrefix(token: string): string {
  return token.slice(0, 16)
}

export async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload))
  return toHex(sig)
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let out = 0
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return out === 0
}

export function nowIso(): string {
  return new Date().toISOString()
}
