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

export function generateGlobalToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return `chg_${toHex(bytes.buffer as ArrayBuffer)}`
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

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

async function cipherKey(secret: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`chuhai-token-cipher:${secret}`))
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

export async function encryptSecret(secret: string, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    await cipherKey(secret),
    new TextEncoder().encode(plain),
  )
  return `${toHex(iv.buffer as ArrayBuffer)}.${toHex(cipher)}`
}

export async function decryptSecret(secret: string, packed: string | null | undefined): Promise<string | null> {
  if (!packed) return null
  const [ivHex, dataHex] = packed.split('.')
  if (!ivHex || !dataHex) return null
  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: hexToBytes(ivHex) },
      await cipherKey(secret),
      hexToBytes(dataHex),
    )
    return new TextDecoder().decode(plain)
  } catch {
    return null
  }
}

export function nowIso(): string {
  return new Date().toISOString()
}
