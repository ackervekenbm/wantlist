// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// All rights reserved.

import { isIP } from 'node:net'
import type { RequestHandler } from 'express'

/**
 * Refuses host names the owner didn't list (comma-separated). Without a login, a hostile page could
 * otherwise point its own name at this server (DNS rebinding) and use the API as if it were the app.
 * Such a page always sends its own name, so `localhost` and IP addresses are safe to answer.
 */
export function hostGuard(allowedHosts = ''): RequestHandler {
  const allowed = new Set(allowedHosts.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean))
  return (req, res, next) => {
    const host = (req.headers.host ?? '').toLowerCase()
    // Without the port; an IPv6 address comes in brackets.
    const name = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.replace(/:\d+$/, '')
    if (name === 'localhost' || isIP(name) !== 0 || allowed.has(name)) return next()
    res.status(421).type('text').send('Unknown host name. Add it to ALLOWED_HOSTS to open wantlist through it.')
  }
}
