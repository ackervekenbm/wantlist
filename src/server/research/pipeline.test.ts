// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Page } from './http'
import type { ProductData } from './product'
import { NOTHING_FITS, NOTHING_NEW, NOT_SHOP_PAGES, ResearchError } from './errors'
import { ModelRouter, type GenerateArgs, type LlmProvider } from './llm'
import { PipelineEngine } from './pipeline'
import { SerperProvider, type SearchProvider, type SearchResult } from './search'
import type { HistoryPick, ResearchHistory } from '../../types'

vi.mock('./http', () => ({ fetchPage: vi.fn() }))

const http = await import('./http')

const HITS: SearchResult[] = [
  { title: 'Wahoo KICKR Headwind', url: 'https://bikeshop.be/headwind', snippet: '€229' },
  { title: 'Lasko fan', url: 'https://www.bol.com/be/nl/p/lasko/123', snippet: '€59' },
]

const LIVE: Page = { status: 'live', title: 'page', text: 'In stock. Quiet 40 dB fan.', product: null }

function product(over: Partial<ProductData>): ProductData {
  return { name: null, brand: null, price: null, availability: 'unknown', image: null, rating: null, ...over }
}

/** Pages by URL; anything not listed is a plain live page without product data. */
function pages(byUrl: Record<string, Partial<Page>>) {
  vi.mocked(http.fetchPage).mockImplementation(async (url) => ({ ...LIVE, ...byUrl[url] }))
}

/** Answers each pipeline step by recognizing its system prompt. */
class StepModel implements LlmProvider {
  readonly id = 'fake'
  verifyPrompt = ''
  shortlists = 0
  learnPrompt = ''
  prompts: string[] = []
  systems: string[] = []
  constructor(
    private readonly answers: {
      plan?: unknown
      learn?: unknown
      candidates?: unknown | unknown[]
      more?: unknown
      verify?: unknown
    },
  ) {}
  async generate(args: GenerateArgs): Promise<unknown> {
    this.prompts.push(args.contents)
    this.systems.push(args.systemInstruction)
    if (args.systemInstruction.includes('learn step')) {
      this.learnPrompt = args.contents
      return (
        this.answers.learn ?? {
          title: 'Quiet cycling fan',
          preferences: { summary: 'a quiet fan', mustHaves: ['quiet'], avoid: ['loud fans'], likes: [] },
          searchQueries: ['quiet indoor cycling fan'],
        }
      )
    }
    if (args.systemInstruction.includes('planning step')) {
      return this.answers.plan ?? { summary: 'a fan', criteria: ['quiet'], searchQueries: ['indoor cycling fan'] }
    }
    if (args.systemInstruction.includes('search-again')) {
      // No new queries by default: the round goes on with what it read.
      return this.answers.more ?? { searchQueries: [] }
    }
    if (args.systemInstruction.includes('candidate-selection')) {
      // An array answers each shortlist pass in turn.
      const c = this.answers.candidates
      if (Array.isArray(c)) return c[this.shortlists++] ?? { candidates: [] }
      return (
        c ?? {
          candidates: [
            { title: 'Wahoo KICKR Headwind', shop: 'Bikeshop', url: 'https://bikeshop.be/headwind', price: '229', why: 'made for this' },
            { title: 'Lasko fan', shop: 'bol', url: 'https://www.bol.com/be/nl/p/lasko/123', price: '59', why: 'cheap' },
          ],
        }
      )
    }
    this.verifyPrompt = args.contents
    return (
      this.answers.verify ?? {
        picks: [
          {
            title: 'Wahoo KICKR Headwind',
            why: 'Speed follows your heart rate',
            caveat: 'Pricey for a fan',
            suppliers: [{ shop: 'Bikeshop', url: 'https://bikeshop.be/headwind', price: '229' }],
          },
          {
            title: 'Lasko fan',
            why: 'Cheap and strong',
            suppliers: [{ shop: 'bol', url: 'https://www.bol.com/be/nl/p/lasko/123', price: '59' }],
          },
        ],
      }
    )
  }
}

function search(fn: (q: string) => SearchResult[] | Error): SearchProvider & { queries: string[] } {
  const queries: string[] = []
  return {
    queries,
    async search(q) {
      queries.push(q)
      const out = fn(q)
      if (out instanceof Error) throw out
      return out
    },
  }
}

function engine(model: LlmProvider, provider: SearchProvider, extra: LlmProvider[] = []) {
  return new PipelineEngine({
    router: new ModelRouter({ chain: [model, ...extra], sleep: async () => {}, backoffBaseMs: 1 }),
    search: provider,
    sleep: async () => {},
  })
}

beforeEach(() => {
  vi.mocked(http.fetchPage).mockReset()
  pages({})
})

describe('PipelineEngine', () => {
  it('plans, searches, shortlists, reads pages, verifies, checks offers and reports its steps', async () => {
    const steps: string[] = []
    const result = await engine(new StepModel({}), search(() => HITS)).research({
      ideaId: 1,
      text: 'a fan for my bike trainer',
      onProgress: (s) => steps.push(s),
    })
    expect(result.brief).toEqual({
      title: '',
      preferences: { summary: 'a fan', mustHaves: ['quiet'], avoid: [], likes: [] },
    })
    expect(result.picks.map((p) => [p.rank, p.title, p.price, p.caveat])).toEqual([
      [1, 'Wahoo KICKR Headwind', 229, 'Pricey for a fan'],
      [2, 'Lasko fan', 59, null],
    ])
    expect(result.picks[0].sourceUrls).toEqual(['https://bikeshop.be/headwind', 'https://www.bol.com/be/nl/p/lasko/123'])
    expect(steps).toEqual([
      'working out what to look for',
      'searching shops and reviews',
      'shortlisting from 2 results',
      'reading 2 pages',
      'searching again',
      'checking the evidence',
      'checking 2 offers at the shops',
    ])
  })

  it('reads every shortlisted page, so the verifier sees all eight candidates', async () => {
    const hits = Array.from({ length: 8 }, (_, i) => ({ title: `Fan ${i}`, url: `https://shop.be/fan-${i}`, snippet: '' }))
    const candidates = { candidates: hits.map((h) => ({ title: h.title, shop: 'Shop', url: h.url })) }
    const model = new StepModel({ candidates, verify: { picks: [] } })
    await engine(model, search(() => hits)).research({ ideaId: 1, text: 'a fan' })
    for (const h of hits) expect(model.verifyPrompt).toContain(`--- PAGE: ${h.url}`)
  })

  it('drops candidates whose page is a category or review page', async () => {
    pages({ 'https://www.bol.com/be/nl/p/lasko/123': { kind: 'article' } })
    const model = new StepModel({})
    const result = await engine(model, search(() => HITS)).research({ ideaId: 1, text: 'a fan' })
    expect(result.picks.map((p) => p.title)).toEqual(['Wahoo KICKR Headwind'])
    expect(model.verifyPrompt).not.toContain('lasko')
  })

  it('stops when every candidate is a category or review page', async () => {
    pages({ 'https://bikeshop.be/headwind': { kind: 'listing' }, 'https://www.bol.com/be/nl/p/lasko/123': { kind: 'article' } })
    const err = await rejection(engine(new StepModel({}), search(() => HITS)).research({ ideaId: 1, text: 'a fan' }))
    expect(err).toMatchObject({ kind: 'no-results', message: NOT_SHOP_PAGES })
  })

  it('never shows category or search pages to the candidate step', async () => {
    const listing = 'https://www.bol.com/be/nl/l/ventilatoren/1234/'
    const model = new StepModel({})
    await engine(model, search(() => [...HITS, { title: 'Ventilatoren', url: listing, snippet: '' }])).research({
      ideaId: 1,
      text: 'a fan',
    })
    expect(model.prompts.join('\n')).not.toContain(listing)
  })

  it('gives every step the budget and notes', async () => {
    const model = new StepModel({})
    await engine(model, search(() => HITS)).research({ ideaId: 1, text: 'fan', budget: 150, notes: 'white, quiet' })
    expect(model.prompts).toHaveLength(4)
    for (const prompt of model.prompts) {
      expect(prompt).toContain('Idea: "fan"')
      expect(prompt).toContain('Budget: at most EUR 150')
      expect(prompt).toContain('User notes (must-haves, constraints): white, quiet')
    }
  })

  it('leaves budget and notes out when there are none', async () => {
    const model = new StepModel({})
    await engine(model, search(() => HITS)).research({ ideaId: 1, text: 'fan', budget: null, notes: null })
    expect(model.prompts.join('\n')).not.toMatch(/Budget:|User notes/)
  })

  it('fetches each page once, reusing verification reads for the offer check', async () => {
    await engine(new StepModel({}), search(() => HITS)).research({ ideaId: 1, text: 'fan' })
    expect(vi.mocked(http.fetchPage).mock.calls.map((c) => c[0]).sort()).toEqual([
      'https://bikeshop.be/headwind',
      'https://www.bol.com/be/nl/p/lasko/123',
    ])
  })

  it('takes price, stock, photo and rating from the shop page and shows them to the verifier', async () => {
    pages({
      'https://bikeshop.be/headwind': {
        product: product({
          name: 'KICKR Headwind',
          price: 249.99,
          availability: 'in_stock',
          image: 'https://bikeshop.be/hw.jpg',
          rating: { value: 4.6, count: 88 },
        }),
      },
    })
    const model = new StepModel({})
    const { picks } = await engine(model, search(() => HITS)).research({ ideaId: 1, text: 'fan' })
    expect(model.verifyPrompt).toContain('Shop data: KICKR Headwind, price EUR 249.99, in stock, rated 4.6/5 (88 reviews)')
    expect(picks[0]).toMatchObject({ price: 249.99, image: 'https://bikeshop.be/hw.jpg', rating: { value: 4.6, count: 88 } })
    expect(picks[0].suppliers[0]).toMatchObject({ price: 249.99, availability: 'in_stock', checked: true })
    expect(picks[1].suppliers[0]).toMatchObject({ price: 59, availability: 'unknown', checked: false })
  })

  it('drops products sold out everywhere and orders offers in stock first', async () => {
    const verify = {
      picks: [
        {
          title: 'Wahoo KICKR Headwind',
          why: 'w',
          suppliers: [
            { shop: 'Bikeshop', url: 'https://bikeshop.be/headwind', price: '199' },
            { shop: 'bol', url: 'https://www.bol.com/be/nl/p/lasko/123', price: '229' },
          ],
        },
        { title: 'Lasko fan', why: 'w', suppliers: [{ shop: 'X', url: 'https://x.be/lasko', price: '59' }] },
      ],
    }
    const hits = [...HITS, { title: 'Lasko', url: 'https://x.be/lasko', snippet: '' }]
    const candidates = {
      candidates: [
        { title: 'Wahoo KICKR Headwind', shop: 'Bikeshop', url: 'https://bikeshop.be/headwind' },
        { title: 'Wahoo KICKR Headwind', shop: 'bol', url: 'https://www.bol.com/be/nl/p/lasko/123' },
        { title: 'Lasko fan', shop: 'X', url: 'https://x.be/lasko' },
      ],
    }
    pages({
      'https://bikeshop.be/headwind': { product: product({ price: 199, availability: 'out_of_stock' }) },
      'https://www.bol.com/be/nl/p/lasko/123': { product: product({ price: 229, availability: 'in_stock' }) },
    })
    pages({
      'https://bikeshop.be/headwind': { product: product({ price: 199, availability: 'out_of_stock' }) },
      'https://www.bol.com/be/nl/p/lasko/123': { product: product({ price: 229, availability: 'in_stock' }) },
      'https://x.be/lasko': { product: product({ price: 59, availability: 'out_of_stock' }) },
    })
    const { picks } = await engine(new StepModel({ verify, candidates }), search(() => hits)).research({
      ideaId: 1,
      text: 'fan',
    })
    expect(picks.map((p) => p.title)).toEqual(['Wahoo KICKR Headwind'])
    expect(picks[0].suppliers.map((s) => s.shop)).toEqual(['bol', 'Bikeshop'])
    expect(picks[0]).toMatchObject({ shop: 'bol', price: 229 })
  })

  it('keeps sold-out products when nothing else is left', async () => {
    const soldOut = { product: product({ availability: 'out_of_stock' }) }
    pages({ 'https://bikeshop.be/headwind': soldOut, 'https://www.bol.com/be/nl/p/lasko/123': soldOut })
    const { picks } = await engine(new StepModel({}), search(() => HITS)).research({ ideaId: 1, text: 'fan' })
    expect(picks.map((p) => p.title)).toEqual(['Wahoo KICKR Headwind', 'Lasko fan'])
  })

  it('gives every model step the shop rules', async () => {
    const model = new StepModel({})
    await engine(model, search(() => HITS)).research({ ideaId: 1, text: 'fan' })
    expect(model.systems).toHaveLength(4)
    for (const system of model.systems) expect(system).toContain('deliver to Belgium')
    const weighing = model.systems.filter((s) => /candidate-selection|verification pass/.test(s))
    expect(weighing).toHaveLength(2)
    expect(weighing.every((system) => system.includes('Prefer known brands'))).toBe(true)
  })

  it('drops dead offers and products left without one', async () => {
    pages({ 'https://bikeshop.be/headwind': { status: 'dead', text: '' } })
    const { picks } = await engine(new StepModel({}), search(() => HITS)).research({ ideaId: 1, text: 'fan' })
    expect(picks.map((p) => p.title)).toEqual(['Lasko fan'])
    expect(picks[0].rank).toBe(1)
  })

  it('keeps offers whose page could not be checked (bot walls)', async () => {
    pages({ 'https://www.bol.com/be/nl/p/lasko/123': { status: 'unknown', text: '' } })
    const { picks } = await engine(new StepModel({}), search(() => HITS)).research({ ideaId: 1, text: 'fan' })
    expect(picks).toHaveLength(2)
  })

  it('tries the next model when candidates use URLs outside the search results', async () => {
    const liar = new StepModel({
      candidates: { candidates: [{ title: 'Made up', shop: 'X', url: 'https://invented.example/p' }] },
    })
    const { picks } = await engine(liar, search(() => HITS), [new StepModel({})]).research({ ideaId: 1, text: 'fan' })
    expect(picks[0].title).toBe('Wahoo KICKR Headwind')
  })

  it('stops for good when no search result fits, instead of trying the round again', async () => {
    const err = await engine(new StepModel({ candidates: { candidates: [] } }), search(() => HITS))
      .research({ ideaId: 1, text: 'fan' })
      .catch((e: unknown) => e)
    expect(err).toMatchObject({ kind: 'no-results', message: NOTHING_FITS, retryable: false })
  })

  it('verifies readable pages before ones behind a bot check', async () => {
    const hits = Array.from({ length: 20 }, (_, i) => ({ title: `Fan ${i}`, url: `https://shop${i}.be/fan`, snippet: '' }))
    const candidates = (from: number) => ({ candidates: hits.slice(from, from + 8).map((h) => ({ title: h.title, shop: 's', url: h.url })) })
    pages(Object.fromEntries(hits.slice(0, 8).map((h) => [h.url, { status: 'unknown' as const, text: '' }])))
    let calls = 0
    const model = new StepModel({ candidates: [candidates(0), candidates(8)], more: { searchQueries: ['other fan'] } })
    await engine(model, search(() => (calls++ === 0 ? hits.slice(0, 8) : hits.slice(8)))).research({ ideaId: 1, text: 'fan' }).catch(() => null)
    for (let i = 8; i < 16; i++) expect(model.verifyPrompt).toContain(`https://shop${i}.be/fan`)
  })

  it('shows nothing when verification rejects every candidate', async () => {
    const { picks } = await engine(new StepModel({ verify: { picks: [] } }), search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
    })
    expect(picks).toEqual([])
  })

  it.each([
    ['no list', {}],
    ['only made-up shop pages', { picks: [{ title: 'Ghost', why: 'w', suppliers: [{ shop: 'X', url: 'https://made-up.example/p', price: '1' }] }] }],
  ])('asks the next model when a verify answer is unusable: %s', async (_, verify) => {
    const { picks } = await engine(new StepModel({ verify }), search(() => HITS), [new StepModel({})]).research({ ideaId: 1, text: 'fan' })
    expect(picks.map((p) => p.title)).toEqual(['Wahoo KICKR Headwind', 'Lasko fan'])
  })

  it('asks for rewording when the searches find nothing', async () => {
    const err = (await engine(new StepModel({}), search(() => []))
      .research({ ideaId: 1, text: 'fan' })
      .catch((e: unknown) => e)) as ResearchError
    expect(err).toBeInstanceOf(ResearchError)
    expect(err.kind).toBe('no-results')
  })

  it('surfaces a refused search key instead of "no results", and stops searching', async () => {
    const refused = new ResearchError('Serper refused the search (HTTP 403)', { kind: 'unavailable', status: 403 })
    const provider = search(() => refused)
    const plan = { summary: '', criteria: [], searchQueries: ['a', 'b', 'c'] }
    const err = (await engine(new StepModel({ plan }), provider)
      .research({ ideaId: 1, text: 'fan' })
      .catch((e: unknown) => e)) as ResearchError
    expect(err.kind).toBe('unavailable')
    expect(err.message).toContain('Serper refused')
    expect(provider.queries).toEqual(['a'])
  })

  it('leaves a long pause asked for by search to the worker', async () => {
    const provider = search(() => new ResearchError('search unavailable', { kind: 'transient', retryAfterMs: 3_600_000 }))
    const err = (await engine(new StepModel({}), provider)
      .research({ ideaId: 1, text: 'fan' })
      .catch((e: unknown) => e)) as ResearchError
    expect(err).toMatchObject({ kind: 'transient', retryAfterMs: 3_600_000 })
    expect(provider.queries).toHaveLength(1)
  })

  it('tolerates one failing query when others return results', async () => {
    const plan = { summary: '', criteria: [], searchQueries: ['broken', 'works'] }
    const provider = search((q) => (q === 'broken' ? new ResearchError('bad query', { kind: 'invalid' }) : HITS))
    const { picks } = await engine(new StepModel({ plan }), provider).research({ ideaId: 1, text: 'fan' })
    expect(picks).toHaveLength(2)
  })
})

function shown(over: Partial<HistoryPick>): HistoryPick {
  return { round: 1, title: 'Old fan', shop: 'Shop', price: null, why: null, reaction: null, reason: null, urls: [], ...over }
}

function history(picks: HistoryPick[], over: Partial<ResearchHistory> = {}): ResearchHistory {
  return {
    mode: 'learn',
    preferences: { summary: 'a fan', mustHaves: ['quiet'], avoid: [], likes: [] },
    preferencesEdited: false,
    picks,
    ...over,
  }
}

async function rejection(p: Promise<unknown>): Promise<ResearchError> {
  return (await p.catch((e: unknown) => e)) as ResearchError
}

describe('PipelineEngine refine rounds', () => {
  const HEADWIND = 'https://bikeshop.be/headwind'
  const LASKO = 'https://www.bol.com/be/nl/p/lasko/123'

  it('round 1 plans and returns a title with preferences', async () => {
    const plan = { title: 'Indoor cycling fan', summary: 'a fan', criteria: ['quiet', 'strong'], searchQueries: ['fan'] }
    const { brief } = await engine(new StepModel({ plan }), search(() => HITS)).research({ ideaId: 1, text: 'fan' })
    expect(brief.title).toBe('Indoor cycling fan')
    expect(brief.preferences.mustHaves).toEqual(['quiet', 'strong'])
  })

  it('keeps the current title when the model gives none', async () => {
    const { brief } = await engine(new StepModel({}), search(() => HITS)).research({ ideaId: 1, text: 'fan', title: 'Mine' })
    expect(brief.title).toBe('Mine')
  })

  it('a refine learns instead of planning, and shows reasons to the model', async () => {
    const model = new StepModel({})
    const steps: string[] = []
    const { brief } = await engine(model, search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ title: 'Loud fan', reaction: 'no', reason: 'too loud', urls: ['https://x.be/loud'] })]),
      onProgress: (s) => steps.push(s),
    })
    expect(model.systems.some((s) => s.includes('planning step'))).toBe(false)
    expect(model.learnPrompt).toContain('too loud')
    expect(steps).toContain('learning from your reactions')
    expect(brief).toMatchObject({ title: 'Quiet cycling fan', preferences: { avoid: ['loud fans'] } })
  })

  it('keeps owner-edited preference items through the learn step', async () => {
    const owner = { summary: 'owner words', mustHaves: ['white'], avoid: ['plastic'], likes: [] }
    const { brief } = await engine(new StepModel({}), search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ reaction: 'no' })], { preferences: owner, preferencesEdited: true }),
    })
    expect(brief.preferences).toEqual({
      summary: 'owner words',
      mustHaves: ['white', 'quiet'],
      avoid: ['plastic', 'loud fans'],
      likes: [],
    })
  })

  it("never repeats an earlier product: by supplier URL, by title, and by the verifier's repeatOf", async () => {
    // Supplier URL: the history pick was bought elsewhere but also offered at the Headwind hit.
    const bySupplier = new StepModel({})
    const r1 = await engine(bySupplier, search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ title: 'Something', urls: ['https://elsewhere.be/x', `${HEADWIND}?utm_source=x`] })]),
    })
    expect(r1.picks.map((p) => p.url)).toEqual([LASKO])
    expect(bySupplier.prompts.find((p) => p.includes('Candidates:'))).not.toContain(HEADWIND)

    // Title: the same product at a new URL.
    const r2 = await engine(new StepModel({}), search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ title: 'Lasko Fan.', urls: ['https://other.be/lasko'] })]),
    })
    expect(r2.picks.map((p) => p.title)).toEqual(['Wahoo KICKR Headwind'])

    // repeatOf: the verifier recognises an earlier model under another name.
    const verify = {
      picks: [
        { title: 'Wahoo Headwind fan', why: 'w', repeatOf: 1, suppliers: [{ shop: 'B', url: HEADWIND, price: '229' }] },
        { title: 'Lasko fan', why: 'w', repeatOf: 0, suppliers: [{ shop: 'bol', url: LASKO, price: '59' }] },
      ],
    }
    const model = new StepModel({ verify })
    const r3 = await engine(model, search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ title: 'KICKR Headwind Smart', urls: ['https://other.be/hw'] })]),
    })
    expect(r3.picks.map((p) => p.title)).toEqual(['Lasko fan'])
    expect(model.verifyPrompt).toContain('1. KICKR Headwind Smart')
  })

  it('stops before the candidate step when every search hit was shown before', async () => {
    const model = new StepModel({})
    const err = await rejection(
      engine(model, search(() => HITS)).research({
        ideaId: 1,
        text: 'fan',
        history: history([shown({ urls: [HEADWIND] }), shown({ urls: [LASKO] })]),
      }),
    )
    expect(err).toMatchObject({ kind: 'no-results', message: NOTHING_NEW })
    expect(model.systems.some((s) => s.includes('candidate-selection'))).toBe(false)
  })

  it('tries the next model, then stops with nothing new, when candidates only repeat by title', async () => {
    const second = new StepModel({})
    const err = await rejection(
      engine(new StepModel({}), search(() => HITS), [second]).research({
        ideaId: 1,
        text: 'fan',
        history: history([
          shown({ title: 'Wahoo KICKR Headwind', urls: ['https://a.be/1'] }),
          shown({ title: 'Lasko fan', urls: ['https://a.be/2'] }),
        ]),
      }),
    )
    expect(second.systems.some((s) => s.includes('candidate-selection'))).toBe(true)
    expect(err).toMatchObject({ kind: 'no-results', message: NOTHING_NEW })
  })

  it('a model with only repeats then a model with invented URLs is retryable, not nothing-new', async () => {
    const liar = new StepModel({
      candidates: { candidates: [{ title: 'Made up', shop: 'X', url: 'https://invented.example/p' }] },
    })
    const err = await rejection(
      engine(new StepModel({}), search(() => HITS), [liar]).research({
        ideaId: 1,
        text: 'fan',
        history: history([
          shown({ title: 'Wahoo KICKR Headwind', urls: ['https://a.be/1'] }),
          shown({ title: 'Lasko fan', urls: ['https://a.be/2'] }),
        ]),
      }),
    )
    expect(err.kind).toBe('invalid')
  })

  it('a model with only repeats then a model failing with invalid JSON is retryable, not nothing-new', async () => {
    const broken = new StepModel({})
    broken.generate = async () => {
      throw new ResearchError('bad json', { kind: 'invalid' })
    }
    const err = await rejection(
      engine(new StepModel({}), search(() => HITS), [broken]).research({
        ideaId: 1,
        text: 'fan',
        history: history([
          shown({ title: 'Wahoo KICKR Headwind', urls: ['https://a.be/1'] }),
          shown({ title: 'Lasko fan', urls: ['https://a.be/2'] }),
        ]),
      }),
    )
    expect(err).toMatchObject({ kind: 'invalid', message: 'bad json' })
  })

  it('does not count shown hits toward the search cap', async () => {
    const old = Array.from({ length: 24 }, (_, i) => ({ title: `Old ${i}`, url: `https://old.be/${i}`, snippet: '' }))
    const learn = {
      title: 't',
      preferences: { summary: 's', mustHaves: [], avoid: [], likes: [] },
      searchQueries: ['first', 'second'],
    }
    const provider = search((q) => (q === 'first' ? old : HITS))
    const { picks } = await engine(new StepModel({ learn }), provider).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ urls: old.map((h) => h.url) })]),
    })
    expect(provider.queries).toEqual(['first', 'second'])
    expect(picks.map((p) => p.title)).toEqual(['Wahoo KICKR Headwind', 'Lasko fan'])
  })

  it('shows nothing in a refine when the verifier rejects everything', async () => {
    const { picks } = await engine(new StepModel({ verify: { picks: [] } }), search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ round: 2, urls: ['https://old.be/1'] })]),
    })
    expect(picks).toEqual([])
  })

  it('stops with nothing new when the verifier only names repeats', async () => {
    const verify = {
      picks: [{ title: 'Lasko fan', why: 'w', repeatOf: 1, suppliers: [{ shop: 'bol', url: LASKO, price: '59' }] }],
    }
    const err = await rejection(
      engine(new StepModel({ verify }), search(() => HITS)).research({
        ideaId: 1,
        text: 'fan',
        history: history([shown({ title: 'Lasko 123', urls: ['https://old.be/1'] })]),
      }),
    )
    expect(err).toMatchObject({ kind: 'no-results', message: NOTHING_NEW })
  })

  it('a fresh start plans again but still excludes rejected products', async () => {
    const model = new StepModel({})
    const { picks } = await engine(model, search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([shown({ title: 'Lasko', reaction: 'no', urls: [LASKO] })], { mode: 'fresh' }),
    })
    expect(model.systems[0]).toContain('planning step')
    expect(model.learnPrompt).toBe('')
    expect(picks.flatMap((p) => p.suppliers.map((s) => s.url))).not.toContain(LASKO)
  })

  it('excludes a reacted pick from an older round', async () => {
    const { picks } = await engine(new StepModel({}), search(() => HITS)).research({
      ideaId: 1,
      text: 'fan',
      history: history([
        shown({ round: 3, title: 'Newer', urls: ['https://new.be/1'] }),
        shown({ round: 1, title: 'Headwind old', reaction: 'maybe', urls: [HEADWIND] }),
      ]),
    })
    expect(picks.map((p) => p.url)).toEqual([LASKO])
  })
})

describe('SerperProvider', () => {
  afterEach(() => vi.unstubAllGlobals())

  function serper(response: Response) {
    vi.stubGlobal('fetch', vi.fn(async () => response))
    return new SerperProvider('key').search('fan')
  }

  it('links shopping results to the offer page, never the image, with source and price', async () => {
    const hits = await serper(
      Response.json({
        organic: [{ title: 'Review', link: 'https://review.example/fan', snippet: 'best fans' }],
        shopping: [
          { title: 'Fan A', link: 'https://shop.example/a', imageUrl: 'https://img.example/a.jpg', source: 'Coolblue', price: '€59,99' },
          { title: 'Fan B', imageUrl: 'https://img.example/b.jpg' },
        ],
      }),
    )
    expect(hits).toEqual([
      { title: 'Review', url: 'https://review.example/fan', snippet: 'best fans' },
      { title: 'Fan A', url: 'https://shop.example/a', snippet: 'Coolblue · €59,99' },
    ])
  })

  it('maps spent credits and bad keys to unavailable, rate limits to transient', async () => {
    const credits = await serper(new Response('{"message":"Not enough credits"}', { status: 400 })).catch((e) => e)
    expect(credits).toMatchObject({ kind: 'unavailable' })
    const key = await serper(new Response('Unauthorized', { status: 403 })).catch((e) => e)
    expect(key).toMatchObject({ kind: 'unavailable' })
    const limited = await serper(new Response('slow', { status: 429 })).catch((e) => e)
    expect(limited).toMatchObject({ kind: 'transient', retryAfterMs: 10_000 })
  })
})

describe('PipelineEngine browsing and searching again', () => {
  const CATEGORY = 'https://lumz.be/spiegels'
  const mirror = (i: number) => ({ title: `Spiegel ${i}`, url: `https://lumz.be/spiegels/spiegel-${i}` })
  const candidate = (r: { title: string; url: string }, shop = 'Lumz') => ({ title: r.title, shop, url: r.url })

  it('browses a category page: its products are offered to the next shortlist and read', async () => {
    const links = [mirror(1), mirror(2), mirror(3)]
    pages({ [CATEGORY]: { kind: 'listing', links } })
    const model = new StepModel({
      candidates: [
        { candidates: [candidate({ title: 'Spiegels', url: CATEGORY }), candidate(HITS[0], 'Bikeshop')] },
        { candidates: links.map((l) => candidate(l)) },
      ],
    })
    const provider = search(() => [...HITS, { title: 'Spiegels | Lumz', url: CATEGORY, snippet: '' }])
    await engine(model, provider).research({ ideaId: 1, text: 'hallway mirror' })
    const shortlists = model.prompts.filter((_, i) => model.systems[i].includes('candidate-selection'))
    expect(shortlists).toHaveLength(2)
    expect(shortlists[1]).toContain(`Spiegel 2 | ${mirror(2).url} | on Lumz's Spiegels page`)
    for (const l of links) expect(model.verifyPrompt).toContain(`--- PAGE: ${l.url}`)
    expect(model.verifyPrompt).not.toContain(`--- PAGE: ${CATEGORY} (`)
    expect(provider.queries).toEqual(['indoor cycling fan'])
  })

  it('searches again with new queries when too few product pages were read', async () => {
    const fresh = [mirror(4), mirror(5)].map((m) => ({ ...m, snippet: '' }))
    const model = new StepModel({
      candidates: [{ candidates: HITS.map((h) => candidate(h, 'Shop')) }, { candidates: fresh.map((m) => candidate(m)) }],
      more: { searchQueries: ['Indoor  cycling fan', 'grote spiegel 180 cm'] },
    })
    const provider = search((q) => (q === 'grote spiegel 180 cm' ? fresh : HITS))
    await engine(model, provider).research({ ideaId: 1, text: 'a fan' })
    // The repeated query is dropped, ignoring case and spacing.
    expect(provider.queries).toEqual(['indoor cycling fan', 'grote spiegel 180 cm'])
    for (const m of fresh) expect(model.verifyPrompt).toContain(`--- PAGE: ${m.url}`)
    expect(model.verifyPrompt).toContain(`--- PAGE: ${HITS[0].url}`)
  })

  it('stops once enough product pages are read', async () => {
    const hits = Array.from({ length: 6 }, (_, i) => ({ ...mirror(i), snippet: '' }))
    const model = new StepModel({ candidates: { candidates: hits.map((h) => candidate(h)) }, verify: { picks: [] } })
    await engine(model, search(() => hits)).research({ ideaId: 1, text: 'mirror' })
    expect(model.systems.some((s) => s.includes('search-again'))).toBe(false)
  })

  it('keeps what it read when a later shortlist fails', async () => {
    pages({ [CATEGORY]: { kind: 'listing', links: [mirror(1)] } })
    const model = new StepModel({
      candidates: [{ candidates: [candidate({ title: 'Spiegels', url: CATEGORY }), candidate(HITS[0], 'Bikeshop')] }, { candidates: [] }],
    })
    const result = await engine(model, search(() => [...HITS, { title: 'Spiegels', url: CATEGORY, snippet: '' }])).research({
      ideaId: 1,
      text: 'mirror',
    })
    expect(result.picks.map((p) => p.title)).toContain('Wahoo KICKR Headwind')
  })
})
