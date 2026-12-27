// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Idea } from '../../types'
import { App } from '../App'
import { BUSY_POLL_MS } from '../hooks/useIdeas'
import { fakeApi, idea, pick, status } from '../test/fakeApi'
import { PickDeck } from './PickDeck'

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

const three = (over: Array<Partial<ReturnType<typeof pick>>> = []) =>
  idea({
    picks: [
      pick({ id: 1, rank: 1, title: 'Alpha', ...over[0] }),
      pick({ id: 2, rank: 2, title: 'Bravo', ...over[1] }),
      pick({ id: 3, rank: 3, title: 'Charlie', ...over[2] }),
    ],
  })

/** The app on idea 1, once the ideas have loaded. */
async function open(ideas: Idea[], serverStatus = status()) {
  const api = fakeApi(ideas, serverStatus)
  history.replaceState(null, '', '#/idea/1')
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  render(<App />)
  await waitFor(() => expect(document.querySelector('.deck')).not.toBeNull())
  return { api, user }
}

const deck = () => within(document.querySelector('.deck-wrap') as HTMLElement)
/** The title on the pick card now showing, or null on the end card. */
const current = () => document.querySelector('.deck .pick-title')?.textContent ?? null
const keys = (title: string) => within(screen.getByRole('group', { name: `Your reaction to ${title}` }))
const pip = (n: number) => deck().getByRole('button', { name: new RegExp(`^Pick ${n}\\b`) })
const wait = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms)
  })

describe('PickDeck moves', () => {
  it('advances to the next unreacted pick after Yes, once the timer runs', async () => {
    const { user } = await open([three([{}, { reaction: 'maybe' }])])
    expect(current()).toBe('Alpha')
    expect(pip(1)).toHaveAttribute('aria-current', 'true')
    await user.click(keys('Alpha').getByRole('button', { name: 'Yes' }))
    expect(current()).toBe('Alpha')
    expect(document.querySelector('.deck .pick')).toHaveClass('out-r')
    await wait(250)
    // Bravo already has a reaction, so the deck skips to Charlie.
    expect(current()).toBe('Charlie')
    expect(pip(3)).toHaveAttribute('aria-current', 'true')
    expect(deck().getByText('Pick 3 of 3')).toBeInTheDocument()
  })

  it('moves on at once, without the 250 ms exit, under reduced motion', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q }))
    const { user } = await open([three()])
    await user.click(keys('Alpha').getByRole('button', { name: 'Yes' }))
    expect(current()).toBe('Bravo')
    expect(document.querySelector('.deck .pick')).not.toHaveClass('out-l')
  })

  it('a rollback inside the 250 ms cancels the advance', async () => {
    const { api } = await open([three()])
    api.failNextPickPatch()
    // Freeze only setTimeout (the 250 ms advance), so a slow machine can't run it out before the
    // rollback lands; the failed response still needs the rest of the event loop to arrive, and
    // waitFor can't be used here because it waits on a setTimeout itself.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const yes = keys('Alpha').getByRole('button', { name: 'Yes' })
    fireEvent.click(yes)
    expect(yes).toHaveAttribute('aria-pressed', 'true')
    const until = performance.now() + 3000
    while (yes.getAttribute('aria-pressed') !== 'false' && performance.now() < until) {
      await act(() => new Promise<void>((r) => setImmediate(r)))
    }
    expect(yes).toHaveAttribute('aria-pressed', 'false')
    await wait(500)
    expect(current()).toBe('Alpha')
  })

  it('a poll keeps the pick you are on', async () => {
    const { api, user } = await open([three()], status({ running: true }))
    await user.click(pip(2))
    expect(current()).toBe('Bravo')
    const before = api.calls.filter((c) => c.path === '/api/ideas').length
    await wait(BUSY_POLL_MS + 10)
    await waitFor(() => expect(api.calls.filter((c) => c.path === '/api/ideas').length).toBeGreaterThan(before))
    expect(current()).toBe('Bravo')
  })
})

describe('Kind of and what is missing', () => {
  it('stays on the pick and saves what is missing', async () => {
    const { api, user } = await open([three()])
    await user.click(keys('Alpha').getByRole('button', { name: 'Kind of' }))
    await wait(500)
    expect(current()).toBe('Alpha')
    const why = screen.getByRole('textbox', { name: "What's missing from Alpha?" })
    expect(why).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Missing a feature' }))
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(current()).toBe('Bravo')
    await waitFor(() =>
      expect(api.writes()).toEqual([
        { method: 'PATCH', path: '/api/picks/1', body: { reaction: 'maybe' } },
        { method: 'PATCH', path: '/api/picks/1', body: { reason: 'Missing a feature' } },
      ]),
    )
  })

  it('switching from No way starts an empty box, since the reason is dropped', async () => {
    const { user } = await open([three([{ reaction: 'no', reason: 'too loud' }])])
    await user.click(pip(1))
    await user.click(keys('Alpha').getByRole('button', { name: 'Kind of' }))
    expect(screen.queryByRole('textbox', { name: /Why not/ })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: "What's missing from Alpha?" })).toHaveValue('')
  })
})

describe('No way and why-not', () => {
  it('stays on the pick and saves the reason once, on Enter then blur', async () => {
    const { api, user } = await open([three()])
    await user.click(keys('Alpha').getByRole('button', { name: 'No way' }))
    await wait(500)
    expect(current()).toBe('Alpha')
    const why = screen.getByRole('textbox', { name: 'Why not Alpha?' })
    expect(why).toHaveFocus()
    await user.type(why, 'too loud{Enter}')
    await user.tab()
    await waitFor(() =>
      expect(api.writes()).toEqual([
        { method: 'PATCH', path: '/api/picks/1', body: { reaction: 'no' } },
        { method: 'PATCH', path: '/api/picks/1', body: { reason: 'too loud' } },
      ]),
    )
  })

  it('a reason typed on one pick goes to that pick when a pip jumps away', async () => {
    const { api, user } = await open([three()])
    await user.click(keys('Alpha').getByRole('button', { name: 'No way' }))
    await user.type(screen.getByRole('textbox', { name: 'Why not Alpha?' }), 'meh')
    await user.click(pip(2))
    expect(current()).toBe('Bravo')
    expect(screen.queryByRole('textbox', { name: /Why not/ })).not.toBeInTheDocument()
    await waitFor(() =>
      expect(api.writes()).toEqual([
        { method: 'PATCH', path: '/api/picks/1', body: { reaction: 'no' } },
        { method: 'PATCH', path: '/api/picks/1', body: { reason: 'meh' } },
      ]),
    )
  })

  it('quick answers toggle on and off, combine, and leave the input alone', async () => {
    const { api, user } = await open([three()])
    await user.click(keys('Alpha').getByRole('button', { name: 'No way' }))
    const pricey = screen.getByRole('button', { name: 'Too expensive' })
    await user.click(pricey)
    await user.click(screen.getByRole('button', { name: 'Not my style' }))
    expect(pricey).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('textbox', { name: 'Why not Alpha?' })).toHaveValue('')
    await user.click(pricey)
    expect(pricey).toHaveAttribute('aria-pressed', 'false')
    await waitFor(() =>
      expect(api.writes().map((w) => w.body)).toEqual([
        { reaction: 'no' },
        { reason: 'Too expensive' },
        { reason: 'Too expensive · Not my style' },
        { reason: 'Not my style' },
      ]),
    )
  })

  it('a quick answer and a typed note are saved together', async () => {
    const { api, user } = await open([three()])
    await user.click(keys('Alpha').getByRole('button', { name: 'No way' }))
    await user.type(screen.getByRole('textbox', { name: 'Why not Alpha?' }), 'too loud')
    await user.click(screen.getByRole('button', { name: 'Not my style' }))
    expect(screen.getByRole('textbox', { name: 'Why not Alpha?' })).toHaveValue('too loud')
    await user.tab()
    await waitFor(() =>
      expect(api.writes()).toEqual([
        { method: 'PATCH', path: '/api/picks/1', body: { reaction: 'no' } },
        { method: 'PATCH', path: '/api/picks/1', body: { reason: 'Not my style · too loud' } },
      ]),
    )
  })

  it('a saved reason comes back as highlighted answers and the note', async () => {
    const { user } = await open([three([{ reaction: 'no', reason: 'Too expensive · too loud' }])])
    await user.click(pip(1))
    expect(screen.getByRole('button', { name: 'Too expensive' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Not my style' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('textbox', { name: 'Why not Alpha?' })).toHaveValue('too loud')
  })

  it('Next saves the reason and moves on', async () => {
    const { api, user } = await open([three()])
    await user.click(keys('Alpha').getByRole('button', { name: 'No way' }))
    await user.type(screen.getByRole('textbox', { name: 'Why not Alpha?' }), 'ugly')
    await user.click(screen.getByRole('button', { name: 'Next' }))
    expect(current()).toBe('Bravo')
    await waitFor(() => expect(api.writes()).toHaveLength(2))
    expect(api.writes()[1]).toEqual({ method: 'PATCH', path: '/api/picks/1', body: { reason: 'ugly' } })
  })

  it('tapping the active reaction clears it and its reason', async () => {
    const { api, user } = await open([three([{ reaction: 'no', reason: 'too loud' }])])
    expect(current()).toBe('Bravo')
    await user.click(pip(1))
    await user.click(keys('Alpha').getByRole('button', { name: 'No way' }))
    await wait(500)
    expect(current()).toBe('Alpha')
    expect(screen.queryByRole('textbox', { name: /Why not/ })).not.toBeInTheDocument()
    expect(api.writes()).toEqual([{ method: 'PATCH', path: '/api/picks/1', body: { reaction: null, reason: null } }])
  })
})

describe('Deck navigation', () => {
  it('pips jump, and the arrow keys move while the card has focus', async () => {
    const { user } = await open([three()])
    await user.click(pip(3))
    expect(current()).toBe('Charlie')
    expect(pip(3)).toHaveAttribute('aria-current', 'true')
    expect(pip(1)).toHaveAttribute('aria-current', 'false')
    ;(document.querySelector('.deck .pick') as HTMLElement).focus()
    await user.keyboard('{ArrowLeft}')
    expect(current()).toBe('Bravo')
    await user.keyboard('{ArrowRight}')
    expect(current()).toBe('Charlie')
  })

  it('shows the end card with the tally after the last pick; Look again goes to pick 1 without a write', async () => {
    const { api, user } = await open([three([{ reaction: 'yes' }, { reaction: 'no' }])])
    expect(current()).toBe('Charlie')
    await user.click(keys('Charlie').getByRole('button', { name: 'Yes' }))
    await wait(250)
    expect(current()).toBeNull()
    expect(deck().getByRole('heading', { name: 'Round 1 sorted' })).toBeInTheDocument()
    expect(deck().getByText('2 yes · 0 kind of · 1 no way')).toBeInTheDocument()
    expect(deck().queryByRole('button', { name: /Refine/ })).not.toBeInTheDocument()
    await user.click(deck().getByRole('button', { name: 'Look again' }))
    expect(current()).toBe('Alpha')
    expect(api.writes()).toEqual([{ method: 'PATCH', path: '/api/picks/3', body: { reaction: 'yes' } }])
  })
})

describe('Pick card', () => {
  const show = (over: Partial<Idea> = {}, onBought = vi.fn()) => {
    render(<PickDeck idea={idea(over)} onReact={vi.fn(async () => {})} onBought={onBought} />)
    return onBought
  }

  it('shows the photo, or the placeholder when it is missing or broken', () => {
    show()
    const img = document.querySelector('.photo img') as HTMLImageElement
    expect(img).toHaveAttribute('src', 'https://bikeshop.be/headwind.jpg')
    expect(img).toHaveAttribute('draggable', 'false')
    expect(img.closest('a')).toHaveAttribute('href', 'https://bikeshop.be/headwind')
    expect(img.closest('a')).toHaveAttribute('target', '_blank')
    expect(screen.queryByText('no photo')).not.toBeInTheDocument()
    fireEvent.error(img)
    expect(document.querySelector('.photo img')).toBeNull()
    expect(screen.getByText('no photo')).toBeInTheDocument()
  })

  it('shows the placeholder without an image', () => {
    show({ picks: [pick({ image: null })] })
    expect(screen.getByText('no photo')).toBeInTheDocument()
  })

  it('shows a checked price, shop, rating, why and caveat', () => {
    show()
    expect(screen.getByText('€ 249,99')).toBeInTheDocument()
    expect(screen.getByText('✓ checked')).toBeInTheDocument()
    expect(screen.getByText(/In stock/)).toBeInTheDocument()
    expect(screen.getByText(/4\.6/)).toBeInTheDocument()
    expect(screen.getByText('Fan speed follows your heart rate')).toBeInTheDocument()
    expect(screen.getByText('Check:').parentElement).toHaveTextContent('Check: Pricey for a fan')
    expect(screen.getByRole('link', { name: /Open shop/ })).toHaveAttribute('href', 'https://bikeshop.be/headwind')
  })

  it('marks a price only seen in search as approximate', () => {
    show({
      picks: [
        pick({
          price: 59,
          suppliers: [{ shop: 'X', url: 'https://x.be/a', price: 59, availability: 'unknown', checked: false }],
        }),
      ],
    })
    expect(screen.getByText('€ 59')).toBeInTheDocument()
    expect(screen.getByText('≈ search price')).toBeInTheDocument()
    expect(screen.queryByText('✓ checked')).not.toBeInTheDocument()
    expect(screen.queryByText(/In stock/)).not.toBeInTheDocument()
  })

  it('flags sold out and over budget', () => {
    show({
      budget: 200,
      picks: [
        pick({
          suppliers: [{ shop: 'X', url: 'https://x.be/a', price: 249.99, availability: 'out_of_stock', checked: true }],
        }),
      ],
    })
    expect(screen.getByText(/Sold out/)).toBeInTheDocument()
    expect(screen.getByText('over budget')).toBeInTheDocument()
  })

  it('lists the other shops', () => {
    show()
    const also = screen.getByText(/^Also at/)
    expect(within(also).getByRole('link', { name: 'bol' })).toHaveAttribute('href', 'https://www.bol.com/be/nl/p/headwind/1')
    expect(also).toHaveTextContent('≈ € 259')
  })

  it('offers "I bought this" on a wanted idea', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onBought = show()
    await user.click(screen.getByRole('button', { name: 'I bought this' }))
    expect(onBought).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }))
  })
})
