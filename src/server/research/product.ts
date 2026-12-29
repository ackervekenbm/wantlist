// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import type { Availability, Rating } from '../../types'
import { cents } from '../../types/bulk'
import { normalizeUrl } from './offers'

/**
 * What a shop page says about its product in machine-readable form:
 * schema.org JSON-LD first (nearly every shop ships it for Google Shopping),
 * OpenGraph / product meta tags as a fallback. Everything is optional.
 */
export interface ProductData {
  name: string | null
  brand: string | null
  /** EUR only; a price in another currency is left out. */
  price: number | null
  availability: Availability
  image: string | null
  rating: Rating | null
}

export function extractProductData(html: string, pageUrl: string): ProductData | null {
  const fromLd = productFromJsonLd(html, pageUrl)
  const fromMeta = productFromMeta(html, pageUrl)
  if (!fromLd && !fromMeta) return null
  const merged: ProductData = {
    name: fromLd?.name ?? fromMeta?.name ?? null,
    brand: fromLd?.brand ?? null,
    price: fromLd?.price ?? fromMeta?.price ?? null,
    availability:
      fromLd && fromLd.availability !== 'unknown' ? fromLd.availability : (fromMeta?.availability ?? 'unknown'),
    image: fromLd?.image ?? fromMeta?.image ?? null,
    rating: fromLd?.rating ?? null,
  }
  const empty = !merged.price && merged.availability === 'unknown' && !merged.image && !merged.rating
  return empty ? null : merged
}

/** What a page is, when it is not one product's shop page. */
export type PageKind = 'listing' | 'article'

const LISTING_TYPES = new Set(['ItemList', 'CollectionPage', 'SearchResultsPage', 'OfferCatalog'])
const ARTICLE_TYPES = new Set(['Article', 'BlogPosting', 'NewsArticle', 'Review', 'TechArticle'])

/**
 * A page nobody can buy one product from: its JSON-LD or OpenGraph calls it a
 * list (category, search) or an article (review, 'top 7'), and it has no
 * product of its own. A product inside a list is a list entry, not the page.
 */
export function pageKindOf(html: string): PageKind | null {
  let own = false
  let listing = false
  let article = [...html.matchAll(/<meta\s[^>]*>/gi)].some((m) => {
    const a = parseAttributes(m[0])
    return a.property?.toLowerCase() === 'og:type' && a.content?.toLowerCase() === 'article'
  })
  const visit = (node: unknown, inList: boolean, depth: number): void => {
    if (depth > 6 || !node || typeof node !== 'object') return
    if (Array.isArray(node)) return node.forEach((n) => visit(n, inList, depth + 1))
    const obj = node as Json
    for (const t of ([] as unknown[]).concat(obj['@type'] ?? [])) {
      if (t === 'Product' || t === 'ProductGroup' || t === 'IndividualProduct') own ||= !inList
      if (LISTING_TYPES.has(String(t))) listing = true
      if (ARTICLE_TYPES.has(String(t))) article = true
    }
    for (const key of ['@graph', 'mainEntity', 'object']) if (key in obj) visit(obj[key], inList, depth + 1)
    for (const key of ['itemListElement', 'item', 'hasPart']) if (key in obj) visit(obj[key], true, depth + 1)
  }
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi
  for (let m = re.exec(html); m; m = re.exec(html)) visit(parseLd(m[1]), false, 0)
  if (own) return null
  return listing ? 'listing' : article ? 'article' : null
}

// ---------------------------------------------------------------------------
// Prices
// ---------------------------------------------------------------------------

/**
 * Reads a EUR amount the way Belgian shops write it: "€ 1.299,00", "129,-",
 * "1 299", "59.99", "from 129". A lone separator followed by exactly three
 * digits is a thousands separator ("1.299" = 1299). A range keeps its low end.
 */
export function parsePriceEur(input: unknown): number | null {
  if (typeof input === 'number') return Number.isFinite(input) && input > 0 ? cents(input) : null
  if (typeof input !== 'string') return null
  const m = /\d[\d.,\u00a0\u202f ]*/.exec(input)
  if (!m) return null
  let s = m[0].replace(/[\u00a0\u202f ]/g, '').replace(/[.,]+$/, '')
  const lastDot = s.lastIndexOf('.')
  const lastComma = s.lastIndexOf(',')
  if (lastDot !== -1 && lastComma !== -1) {
    const decimal = lastDot > lastComma ? '.' : ','
    const thousands = decimal === '.' ? ',' : '.'
    s = s.split(thousands).join('').replace(decimal, '.')
  } else if (lastDot !== -1 || lastComma !== -1) {
    const sep = lastDot !== -1 ? '.' : ','
    const parts = s.split(sep)
    const tail = parts[parts.length - 1]
    s = parts.length > 2 || tail.length === 3 ? parts.join('') : `${parts[0]}.${tail}`
  }
  const value = Number.parseFloat(s)
  return Number.isFinite(value) && value > 0 ? cents(value) : null
}

// ---------------------------------------------------------------------------
// JSON-LD
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>

function productFromJsonLd(html: string, pageUrl: string): ProductData | null {
  const own: Json[] = []
  const listed: Json[] = []
  const re = /<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const parsed = parseLd(m[1])
    if (parsed !== undefined) collectProducts(parsed, own, listed, 0)
  }
  // An entry of a list (related products) is not what the page sells, so it only counts when nothing else does.
  const products = own.length > 0 ? own : listed
  if (products.length === 0) return null
  // The one with this page's URL (a size or colour), else the first with offers: related products usually come without.
  const isHere = (p: Json) => [p, ...([] as unknown[]).concat(p.offers)].some((x) => isPage((x as Json | null)?.url, pageUrl))
  const product = products.find((p) => p.offers && isHere(p)) ?? products.find((p) => p.offers) ?? products[0]
  const offer = bestOffer(product.offers, pageUrl)
  return {
    name: str(product.name),
    brand: typeof product.brand === 'string' ? product.brand : str((product.brand as Json | undefined)?.name),
    price: offer.price,
    availability: offer.availability,
    image: imageUrl(product.image, pageUrl),
    rating: rating(product.aggregateRating),
  }
}

function parseLd(text: string): unknown {
  const cleaned = text.trim().replace(/^<!--/, '').replace(/-->$/, '')
  try {
    return JSON.parse(cleaned)
  } catch {
    // Shops hand-write these; tolerate raw newlines inside strings.
    try {
      return JSON.parse(cleaned.replace(/[\r\n\t]+/g, ' '))
    } catch {
      return undefined
    }
  }
}

function collectProducts(node: unknown, out: Json[], listed: Json[], depth: number): void {
  if (depth > 6 || !node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const n of node) collectProducts(n, out, listed, depth + 1)
    return
  }
  const obj = node as Json
  const types = ([] as unknown[]).concat(obj['@type'] ?? [])
  if (types.some((t) => t === 'Product' || t === 'ProductGroup' || t === 'IndividualProduct')) {
    out.push(obj)
    // A ProductGroup carries offers on its variants.
    if (Array.isArray(obj.hasVariant)) {
      const offers = (obj.hasVariant as Json[]).flatMap((v) =>
        ([] as unknown[]).concat(v?.offers ?? []).map((o) => ({ url: v.url, ...(o as Json) })),
      )
      if (offers.length > 0) out.push({ ...obj, offers })
    }
  }
  // `object`: a BuyAction wrapping the product (MediaMarkt).
  for (const key of ['@graph', 'mainEntity', 'object']) {
    if (key in obj) collectProducts(obj[key], out, listed, depth + 1)
  }
  for (const key of ['itemListElement', 'item']) {
    if (key in obj) collectProducts(obj[key], listed, listed, depth + 1)
  }
}

/**
 * The offer to show: the cheapest one in stock, else the cheapest one at all.
 * Offers in another currency are ignored. When some offers are for this very
 * page (its size or colour), or are new next to used ones, only those count.
 */
function bestOffer(offers: unknown, pageUrl: string): { price: number | null; availability: Availability } {
  const eur = ([] as unknown[])
    .concat(offers ?? [])
    .filter((o): o is Json => !!o && typeof o === 'object')
    .filter((o) => {
      const currency = str(o.priceCurrency) ?? str((o.priceSpecification as Json | undefined)?.priceCurrency)
      return !currency || currency.toUpperCase() === 'EUR'
    })
  const only = (xs: Json[], keep: (o: Json) => boolean) => (xs.some(keep) ? xs.filter(keep) : xs)
  const forPage = only(eur, (o) => priceOf(o) !== null && isPage(o.url, pageUrl))
  const list = only(forPage, (o) => !/used|refurbished|damaged/i.test(String(o.itemCondition ?? '')))
    .map((o) => ({
      price: priceOf(o),
      availability: availabilityOf(o.availability),
    }))
  const cheapest = (xs: typeof list) =>
    xs.filter((x) => x.price !== null).sort((a, b) => (a.price as number) - (b.price as number))[0]
  return (
    cheapest(list.filter((x) => x.availability === 'in_stock')) ??
    cheapest(list) ??
    list.find((x) => x.availability !== 'unknown') ?? { price: null, availability: 'unknown' }
  )
}

const priceOf = (o: Json): number | null =>
  parsePriceEur(o.price) ?? parsePriceEur(o.lowPrice) ?? parsePriceEur((o.priceSpecification as Json | undefined)?.price)

function isPage(url: unknown, pageUrl: string): boolean {
  const absolute = absoluteHttpUrl(str(url), pageUrl)
  return absolute !== null && normalizeUrl(absolute) === normalizeUrl(pageUrl)
}

export function availabilityOf(value: unknown): Availability {
  const v = String(value ?? '').toLowerCase()
  if (!v) return 'unknown'
  if (/outofstock|soldout|discontinued|out of stock|oos/.test(v)) return 'out_of_stock'
  if (/preorder|presale|backorder|pre-order/.test(v)) return 'preorder'
  if (/instock|limitedavailability|onlineonly|in stock|in_stock/.test(v)) return 'in_stock'
  return 'unknown'
}

function rating(value: unknown): Rating | null {
  if (!value || typeof value !== 'object') return null
  const r = value as Json
  const raw = Number.parseFloat(String(r.ratingValue ?? '').replace(',', '.'))
  if (!Number.isFinite(raw) || raw <= 0) return null
  // Without a stated maximum, 8.9 is out of 10.
  const best = Number.parseFloat(String(r.bestRating ?? '').replace(',', '.')) || (raw <= 5 ? 5 : raw <= 10 ? 10 : 100)
  const count = Number.parseInt(String(r.reviewCount ?? r.ratingCount ?? ''), 10)
  return {
    value: Math.round(((raw / best) * 5) * 10) / 10,
    count: Number.isFinite(count) ? count : null,
  }
}

function imageUrl(value: unknown, pageUrl: string): string | null {
  const first = ([] as unknown[]).concat(value ?? [])[0]
  const raw = typeof first === 'string' ? first : str((first as Json | undefined)?.url) ?? str((first as Json | undefined)?.contentUrl)
  return photoUrl(raw, pageUrl)
}

/** A photo is loaded by your own browser, so only from a public host name: never an IP address or a name at home. */
function photoUrl(raw: string | null, pageUrl: string): string | null {
  const url = absoluteHttpUrl(raw, pageUrl)
  const host = url && new URL(url).hostname.replace(/\.$/, '')
  return host && /\.[a-z][a-z0-9-]*$/i.test(host) && !/\.(local|localhost|lan|home|internal|arpa)$/i.test(host) ? url : null
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

// ---------------------------------------------------------------------------
// Meta tags (OpenGraph, product:*)
// ---------------------------------------------------------------------------

function productFromMeta(html: string, pageUrl: string): ProductData | null {
  const meta = new Map<string, string>()
  // Microdata also states values as <link itemprop="availability" href="https://schema.org/InStock">.
  for (const m of html.matchAll(/<(?:meta|link)\s[^>]*>/gi)) {
    const attrs = parseAttributes(m[0])
    const key = (attrs.property ?? attrs.name ?? attrs.itemprop)?.toLowerCase()
    const content = attrs.content ?? (attrs.itemprop ? attrs.href : undefined)
    if (key && content !== undefined && !meta.has(key)) meta.set(key, content)
  }
  const currency = meta.get('product:price:currency') ?? meta.get('og:price:currency') ?? meta.get('pricecurrency')
  const eur = !currency || currency.toUpperCase() === 'EUR'
  const price = eur
    ? parsePriceEur(meta.get('product:price:amount') ?? meta.get('og:price:amount') ?? meta.get('price'))
    : null
  const availability = availabilityOf(
    meta.get('product:availability') ?? meta.get('og:availability') ?? meta.get('availability'),
  )
  const image = photoUrl(meta.get('og:image') ?? meta.get('og:image:url') ?? null, pageUrl)
  if (price === null && availability === 'unknown' && !image) return null
  return { name: meta.get('og:title') ?? null, brand: null, price, availability, image, rating: null }
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const m of tag.matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    attrs[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '')
  }
  return attrs
}

export function absoluteHttpUrl(raw: string | null, base: string): string | null {
  if (!raw) return null
  try {
    const u = new URL(raw, base)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.toString() : null
  } catch {
    return null
  }
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&euro;/gi, '€')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code) => safeCodePoint(parseInt(code, 10)))
    .replace(/&amp;/gi, '&')
}

function safeCodePoint(n: number): string {
  return Number.isInteger(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''
}
