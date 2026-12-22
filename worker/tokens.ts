function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

export function generateApiToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return `cht_${toHex(bytes.buffer)}`
}

export async function hashApiToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return toHex(digest)
}

async function deriveAesKey(secret: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`chuhai-token:${secret}`))
  return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt'])
}

export async function encryptApiToken(secret: string, token: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveAesKey(secret)
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token))
  const packed = new Uint8Array(iv.length + cipher.byteLength)
  packed.set(iv, 0)
  packed.set(new Uint8Array(cipher), iv.length)
  return toBase64(packed)
}

export async function decryptApiToken(secret: string, payload: string): Promise<string | null> {
  if (!payload) return null
  try {
    const packed = fromBase64(payload)
    if (packed.length < 13) return null
    const iv = packed.slice(0, 12)
    const data = packed.slice(12)
    const key = await deriveAesKey(secret)
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data)
    return new TextDecoder().decode(plain)
  } catch {
    return null
  }
}

export function extractApiToken(
  input: {
    authorization?: string | null
    apiToken?: string | null
    apiKey?: string | null
    queryToken?: string | null
    pathToken?: string | null
  },
  prefer: 'header' | 'query' = 'header',
): string | undefined {
  const bearer = input.authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim()
  const headerToken = bearer || input.apiToken?.trim() || input.apiKey?.trim() || undefined
  const query = input.queryToken?.trim()
  const path = input.pathToken?.trim()
  const urlToken = query || path || undefined
  if (prefer === 'query') return urlToken || headerToken
  return headerToken || urlToken
}

export function tokenFromMcpPath(pathname: string): string | undefined {
  const match = pathname.match(/^\/mcp\/([^/]+)\/?$/)
  if (!match?.[1]) return undefined
  try {
    return decodeURIComponent(match[1]).trim() || undefined
  } catch {
    return match[1].trim() || undefined
  }
}

export function tokenPrefix(token: string): string {
  return token.slice(0, 10)
}
