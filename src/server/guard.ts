// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { isIP } from 'node:net'
import type { RequestHandler } from 'express'

/**
 * Refuses host names the owner didn't list (comma-separated). Without a login, a hostile page could
 * otherwise point its own name at this server (DNS rebinding) and use the API as if it were the app.
 * Such a page always sends its own name, so `localhost` and IP addresses are safe to answer.
 */
export function hostGuard(allowedHosts = ''): RequestHandler {
  // A name copied from the address bar may come with https://, a port or a slash: keep just the name.
  const nameOf = (h: string) => h.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[:/].*$/, '')
  const allowed = new Set(allowedHosts.split(',').map(nameOf).filter(Boolean))
  return (req, res, next) => {
    const host = (req.headers.host ?? '').toLowerCase()
    // Without the port; an IPv6 address comes in brackets.
    const name = host.startsWith('[') ? host.slice(1, host.indexOf(']')) : host.replace(/:\d+$/, '')
    if (name === 'localhost' || isIP(name) !== 0 || allowed.has(name)) return next()
    res.status(421).type('text').send('Unknown host name. Add it to ALLOWED_HOSTS to open wantlist through it.')
  }
}

/**
 * Refuses a POST that isn't labelled as JSON. A browser lets any website send other POSTs here
 * unasked; for JSON it first asks this server, which never agrees. PATCH and DELETE always need that.
 */
export const jsonPostsOnly: RequestHandler = (req, res, next) => {
  if (req.method !== 'POST' || /^application\/json\b/i.test(req.headers['content-type'] ?? '')) return next()
  res.status(415).json({ error: 'Only JSON requests are accepted. Reload the page and try again.' })
}
