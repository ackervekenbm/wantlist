// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest'
import { availabilityOf, decodeEntities, extractProductData, pageKindOf, parsePriceEur } from './product'

const PAGE = 'https://shop.be/nl/p/fan/123'

function ld(...blocks: unknown[]): string {
  return blocks.map((b) => `<script type="application/ld+json">${JSON.stringify(b)}</script>`).join('\n')
}

describe('parsePriceEur', () => {
  it.each([
    ['229', 229],
    ['€ 229,99', 229.99],
    ['229.99', 229.99],
    ['€1.299', 1299],
    ['1.299,00 €', 1299],
    ['1,299.00', 1299],
    ['1 299,95', 1299.95],
    ['1\u00a0299', 1299],
    ['129,-', 129],
    ['from €129', 129],
    ['129-180', 129],
    ['12.345.678', 12345678],
    ['0', null],
    ['', null],
    ['n/a', null],
  ])('%s → %s', (input, expected) => {
    expect(parsePriceEur(input)).toBe(expected)
  })

  it('accepts numbers and rejects everything else', () => {
    expect(parsePriceEur(59.999)).toBe(60)
    expect(parsePriceEur(-3)).toBeNull()
    expect(parsePriceEur(Number.NaN)).toBeNull()
    expect(parsePriceEur(null)).toBeNull()
    expect(parsePriceEur({ price: 3 })).toBeNull()
  })
})

describe('availabilityOf', () => {
  it('maps schema.org values and plain words', () => {
    expect(availabilityOf('https://schema.org/InStock')).toBe('in_stock')
    expect(availabilityOf('http://schema.org/LimitedAvailability')).toBe('in_stock')
    expect(availabilityOf('OutOfStock')).toBe('out_of_stock')
    expect(availabilityOf('https://schema.org/Discontinued')).toBe('out_of_stock')
    expect(availabilityOf('https://schema.org/PreOrder')).toBe('preorder')
    expect(availabilityOf('BackOrder')).toBe('preorder')
    expect(availabilityOf('in stock')).toBe('in_stock')
    expect(availabilityOf('')).toBe('unknown')
    expect(availabilityOf(undefined)).toBe('unknown')
  })
})

describe('extractProductData', () => {
  it('reads a plain Product with one Offer', () => {
    const html = ld({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: 'Wahoo KICKR Headwind',
      brand: { '@type': 'Brand', name: 'Wahoo' },
      image: ['/img/headwind.jpg', '/img/2.jpg'],
      aggregateRating: { '@type': 'AggregateRating', ratingValue: '4.6', reviewCount: '88' },
      offers: {
        '@type': 'Offer',
        price: '249.99',
        priceCurrency: 'EUR',
        availability: 'https://schema.org/InStock',
      },
    })
    expect(extractProductData(html, PAGE)).toEqual({
      name: 'Wahoo KICKR Headwind',
      brand: 'Wahoo',
      price: 249.99,
      availability: 'in_stock',
      image: 'https://shop.be/img/headwind.jpg',
      rating: { value: 4.6, count: 88 },
    })
  })

  it('finds the product inside @graph and skips related products without offers', () => {
    const html = ld({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'Fans' },
        { '@type': 'BreadcrumbList', itemListElement: [] },
        { '@type': ['Product'], name: 'Related fan' },
        {
          '@type': ['Product', 'Thing'],
          name: 'The fan',
          offers: [{ '@type': 'Offer', price: 59, priceCurrency: 'EUR', availability: 'OutOfStock' }],
        },
      ],
    })
    expect(extractProductData(html, PAGE)).toMatchObject({ name: 'The fan', price: 59, availability: 'out_of_stock' })
  })

  it('prefers the cheapest offer in stock, and ignores other currencies', () => {
    const html = ld({
      '@type': 'Product',
      name: 'Fan',
      offers: [
        { '@type': 'Offer', price: '39', priceCurrency: 'GBP', availability: 'InStock' },
        { '@type': 'Offer', price: '45', priceCurrency: 'EUR', availability: 'OutOfStock' },
        { '@type': 'Offer', price: '55', priceCurrency: 'EUR', availability: 'InStock' },
        { '@type': 'Offer', price: '52', priceCurrency: 'EUR', availability: 'InStock' },
      ],
    })
    expect(extractProductData(html, PAGE)).toMatchObject({ price: 52, availability: 'in_stock' })
  })

  it('reads AggregateOffer low prices and ProductGroup variants', () => {
    const aggregate = ld({
      '@type': 'Product',
      name: 'Fan',
      offers: { '@type': 'AggregateOffer', lowPrice: '79,95', highPrice: '99', priceCurrency: 'EUR' },
    })
    expect(extractProductData(aggregate, PAGE)?.price).toBe(79.95)

    const group = ld({
      '@type': 'ProductGroup',
      name: 'Fan',
      hasVariant: [{ '@type': 'Product', offers: { price: '64.00', priceCurrency: 'EUR', availability: 'InStock' } }],
    })
    expect(extractProductData(group, PAGE)).toMatchObject({ price: 64, availability: 'in_stock' })
  })

  it('normalizes ratings to a 5-point scale', () => {
    const html = ld({
      '@type': 'Product',
      offers: { price: 10 },
      aggregateRating: { ratingValue: '9,2', bestRating: '10', ratingCount: 12 },
    })
    expect(extractProductData(html, PAGE)?.rating).toEqual({ value: 4.6, count: 12 })
  })

  it('tolerates broken JSON-LD and falls back to meta tags', () => {
    const html = `
      <script type="application/ld+json">{ "@type": "Product", "name": "Fan", </script>
      <meta property="og:title" content="Quiet fan">
      <meta property="og:image" content="//cdn.shop.be/fan.jpg">
      <meta property="product:price:amount" content="1.299,00">
      <meta property="product:price:currency" content="EUR">
      <meta content="instock" property="product:availability">`
    expect(extractProductData(html, PAGE)).toEqual({
      name: 'Quiet fan',
      brand: null,
      price: 1299,
      availability: 'in_stock',
      image: 'https://cdn.shop.be/fan.jpg',
      rating: null,
    })
  })

  it('accepts JSON-LD with raw newlines in strings', () => {
    const html = '<script type="application/ld+json">{"@type":"Product","name":"Fan\nPro","offers":{"price":"19"}}</script>'
    expect(extractProductData(html, PAGE)).toMatchObject({ name: 'Fan Pro', price: 19 })
  })

  it('returns null for pages without product data', () => {
    expect(extractProductData('<html><title>Blog</title><p>best fans</p></html>', PAGE)).toBeNull()
    expect(extractProductData(ld({ '@type': 'Article', headline: 'x' }), PAGE)).toBeNull()
  })

  it('finds a Product wrapped in a BuyAction (MediaMarkt)', () => {
    const html = ld({
      '@context': 'https://schema.org/',
      '@type': 'BuyAction',
      object: {
        '@type': 'Product',
        brand: { '@type': 'Brand', name: 'Brabantia' },
        name: 'Brabantia StepUp Pedaalemmer 10 liter',
        offers: [{ '@type': 'Offer', price: 34.95, priceCurrency: 'EUR', availability: 'https://schema.org/InStock' }],
      },
    })
    expect(extractProductData(html, PAGE)).toMatchObject({ brand: 'Brabantia', price: 34.95, availability: 'in_stock' })
  })

  it('reads stock from a microdata link tag (Supra Bazar)', () => {
    const html = `
      <meta itemprop="price" content="32.99">
      <meta itemprop="priceCurrency" content="EUR">
      <link itemprop="availability" href="https://schema.org/InStock"/>`
    expect(extractProductData(html, PAGE)).toMatchObject({ price: 32.99, availability: 'in_stock' })
  })

  const ld = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`
  const offer = (price: number, over = {}) => ({ '@type': 'Offer', price, priceCurrency: 'EUR', availability: 'https://schema.org/InStock', ...over })
  const read = (data: unknown, url = PAGE) => extractProductData(ld(data), url)

  it("takes the page's own product over an entry of a related-products list", () => {
    const list = { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', item: { '@type': 'Product', name: 'Cable', offers: offer(4.99) } }] }
    expect(read([list, { '@type': 'Product', name: 'Fan', offers: offer(89) }])).toMatchObject({ name: 'Fan', price: 89 })
    expect(read(list)).toMatchObject({ name: 'Cable', price: 4.99 })
  })

  it('weighs the offers of every variant, and takes the variant this page is about', () => {
    const group = {
      '@type': 'ProductGroup',
      name: 'Shoe',
      hasVariant: [
        { '@type': 'Product', url: '/shoe?size=36', offers: offer(99, { availability: 'https://schema.org/OutOfStock' }) },
        { '@type': 'Product', url: '/shoe?size=37', offers: offer(79) },
        { '@type': 'Product', url: '/shoe?size=38', offers: [offer(85)] },
      ],
    }
    expect(read(group, 'https://shop.be/shoe')).toMatchObject({ price: 79, availability: 'in_stock' })
    expect(read(group, 'https://shop.be/shoe?size=38')).toMatchObject({ price: 85, availability: 'in_stock' })
    expect(read(group, 'https://shop.be/shoe?size=36')).toMatchObject({ price: 99, availability: 'out_of_stock' })
  })

  it("finds this page's size among separate products, and behind a group's own from-price", () => {
    const sizes = [37, 38].map((n) => ({ '@type': 'Product', url: `/shoe?size=${n}`, offers: offer(n === 37 ? 79 : 85) }))
    const page = 'https://shop.be/shoe?size=38'
    expect(read(sizes, page)?.price).toBe(85)
    const group = { '@type': 'ProductGroup', url: '/shoe', offers: { '@type': 'AggregateOffer', lowPrice: 79, priceCurrency: 'EUR' }, hasVariant: sizes }
    expect(read(group, page)?.price).toBe(85)
    expect(read(group, 'https://shop.be/shoe')?.price).toBe(79)
  })

  it('keeps a price when the offer for this page has none', () => {
    expect(read({ '@type': 'Product', offers: [{ '@type': 'Offer', url: PAGE }, offer(50)] })?.price).toBe(50)
  })

  it('does not take the price of a used one when it is sold new too', () => {
    const used = offer(300, { itemCondition: 'https://schema.org/UsedCondition' })
    const fresh = offer(500, { itemCondition: 'https://schema.org/NewCondition' })
    expect(read({ '@type': 'Product', offers: [used, fresh] })).toMatchObject({ price: 500 })
    expect(read({ '@type': 'Product', offers: used })).toMatchObject({ price: 300 })
  })

  it('reads a rating above 5 without a stated maximum as out of 10', () => {
    expect(read({ '@type': 'Product', aggregateRating: { ratingValue: 8.9 } })?.rating?.value).toBe(4.5)
  })

  it('takes photos from public host names only', () => {
    const image = (url: string) => read({ '@type': 'Product', image: url, offers: offer(5) })?.image
    expect(image('https://cdn.shop.be/a.jpg')).toBe('https://cdn.shop.be/a.jpg')
    for (const url of ['http://192.168.1.1/x', 'http://[fe80::1]/x', 'http://localhost/x', 'http://nas/x', 'http://nas.local/x', 'http://2130706433/x'])
      expect(image(url)).toBeNull()
  })

  it('never returns a non-http image URL', () => {
    const html = ld({ '@type': 'Product', image: 'javascript:alert(1)', offers: { price: 5 } })
    expect(extractProductData(html, PAGE)?.image).toBeNull()
  })
})

describe('decodeEntities', () => {
  it('decodes named and numeric entities, ampersand last', () => {
    expect(decodeEntities('Fan &amp;lt;3 &euro;&#160;59 &#x41; &quot;x&quot;')).toBe('Fan &lt;3 €\u00a059 A "x"')
    expect(decodeEntities('&#99999999;')).toBe('')
  })
})

describe('pageKindOf', () => {
  const product = { '@type': 'Product', name: 'Fan', offers: { price: '59', priceCurrency: 'EUR' } }

  it('calls a list of products a listing, even when its entries carry prices', () => {
    const list = { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', item: product }] }
    expect(pageKindOf(ld(list))).toBe('listing')
    expect(pageKindOf(ld({ '@type': 'CollectionPage' }))).toBe('listing')
  })

  it('calls a review or blog post an article, from JSON-LD or og:type in either attribute order', () => {
    expect(pageKindOf(ld({ '@graph': [{ '@type': 'WebPage' }, { '@type': 'BlogPosting' }] }))).toBe('article')
    expect(pageKindOf('<meta property="og:type" content="article">')).toBe('article')
    expect(pageKindOf('<meta content="article" property="og:type">')).toBe('article')
  })

  it('leaves a product page alone, related-product lists and all', () => {
    const related = { '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', item: product }] }
    expect(pageKindOf(ld(product, related))).toBeNull()
    expect(pageKindOf(ld({ '@type': 'BuyAction', object: product }))).toBeNull()
    expect(pageKindOf('<meta property="og:type" content="product">' + ld({ '@type': 'BreadcrumbList' }))).toBeNull()
    expect(pageKindOf('<html>no markup</html>')).toBeNull()
  })
})
