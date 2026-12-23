import type { Context } from 'hono'
import { isAppError } from './errors'

export function ok(c: Context, data: unknown, status = 200) {
  return c.json({ success: true, data, request_id: c.get('requestId') }, status as 200)
}

export function fail(c: Context, err: unknown) {
  if (isAppError(err)) {
    return c.json(
      {
        success: false,
        error: { code: err.code, message: err.message },
        request_id: c.get('requestId'),
      },
      err.status as 400,
    )
  }
  return c.json(
    {
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      request_id: c.get('requestId'),
    },
    500,
  )
}

export function clientIp(c: Context): string {
  return c.req.header('CF-Connecting-IP') || c.req.header('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown'
}
