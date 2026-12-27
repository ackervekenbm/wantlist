// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { HuntTarget, Idea, OfferFacts, Pick, Purchase, ServerStatus } from '../../types'
import { App } from '../App'
import { fakeApi, idea, pick, status } from '../test/fakeApi'

async function open(ideas: Idea[], serverStatus?: ServerStatus) {
  const api = fakeApi(ideas, serverStatus)
  history.replaceState(null, '', '#/idea/1')
  const user = userEvent.setup()
  render(<App />)
  await screen.findByRole('form', { name: 'Add an idea' })
  await waitFor(() => expect(screen.queryByLabelText('loading')).not.toBeInTheDocument())
  return { api, user }
}

const pane = () => within(document.querySelector('.pane-right') as HTMLElement)

const target: HuntTarget = {
  product: 'Feliway Friends refill',
  variant: '48 ml vial',
  condition: 'new',
  exclude: ['Optimum', 'Classic'],
  unit: 'vial',
}

/** One shop's offer from hunt round 2; checked and in stock unless overridden. */
function offer(id: number, shop: string, price: number, facts: Partial<OfferFacts>, checked = true): Pick {
  const url = `https://${shop.toLowerCase()}.be/feliway`
  return pick({
    id,
    round: 2,
    rank: id,
    kind: 'offer',
    title: `Feliway Friends navulling at ${shop}`,
    shop,
    url,
    price,
    suppliers: [{ shop, url, price, availability: checked ? 'in_stock' : 'unknown', checked }],
    offer: {
      match: 'exact',
      mismatch: null,
      packs: 1,
      unitsPerPack: 1,
      delivery: { kind: 'free', cost: null, threshold: null },
      delivered: price,
      perUnit: price,
      condition: 'new',
      sellerNote: null,
      group: 'exact',
      ...facts,
    },
  })
}

const lastTime: Purchase = {
  id: 9,
  ideaId: 1,
  at: '2026-09-14T10:00:00.000Z',
  shop: 'Zooplus',
  url: 'https://zooplus.be/feliway',
  title: 'Feliway Friends navulling',
  variant: '48 ml vial',
  packs: 3,
  unitsPerPack: 1,
  unitLabel: 'vial',
  paid: 65.85,
  perUnit: 21.95,
}

const offers = [
  offer(11, 'Zooplus', 59.95, { packs: 3, delivered: 59.95, perUnit: 19.98, group: 'best' }),
  offer(12, 'Bol', 124.9, { packs: 6, delivered: 124.9, perUnit: 20.82 }),
  offer(13, '24PHARMA', 28.5, { delivery: { kind: 'unknown', cost: null, threshold: null }, delivered: null, perUnit: null }, false),
  offer(14, 'Dierenwinkel', 55, { packs: 3, delivery: { kind: 'pickup_only', cost: null, threshold: null }, delivered: null, group: 'unavailable' }),
  offer(15, 'Medpets', 49.95, { packs: 3, match: 'mismatch', mismatch: 'Optimum', group: 'mismatch' }),
  offer(16, 'Petshop', 39.95, { packs: 2, match: 'mismatch', mismatch: 'Classic', group: 'mismatch' }),
]

function feliway(over: Partial<Idea> = {}): Idea {
  return idea({
    mode: 'hunt',
    text: 'Feliway friends navulling',
    title: 'Feliway Friends refill',
    round: 2,
    target,
    refill: true,
    purchases: [lastTime],
    preferences: null,
    picks: offers,
    ...over,
  })
}

describe('Hunt: the target plate', () => {
  it('shows the product, variant and exclusions, and editing the variant patches the target', async () => {
    const { api, user } = await open([feliway()])
    expect(pane().getByText('HUNT · REFILL')).toBeInTheDocument()
    expect(pane().getByText('Feliway Friends refill · 48 ml vial')).toBeInTheDocument()
    expect(pane().getByText(/Not Optimum, not Classic/)).toBeInTheDocument()

    await user.click(pane().getByRole('button', { name: /Edit target/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit target' }))
    const variant = sheet.getByRole('textbox', { name: 'Variant' })
    await user.clear(variant)
    await user.type(variant, '3 × 48 ml vial')
    // The offers in hand were matched against the old variant: only a new hunt can judge them.
    expect(sheet.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    await user.type(variant, '{Enter}')
    await waitFor(() =>
      expect(api.writes()).toEqual([
        { method: 'PATCH', path: '/api/ideas/1', body: { target: { ...target, variant: '3 × 48 ml vial', quantity: null } } },
        { method: 'POST', path: '/api/ideas/1/rerun', body: undefined },
      ]),
    )
  })

  it('keeps plain Save on a covered hunt, so an edit never wakes it', async () => {
    const { api, user } = await open([feliway({ list: 'bought', status: 'done' })])
    await user.click(pane().getByRole('button', { name: /Edit target/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit target' }))
    await user.type(sheet.getByRole('textbox', { name: 'Variant' }), 's')
    await user.click(sheet.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.writes().map((w) => w.method)).toEqual(['PATCH']))
  })
})

describe('Hunt: the best offer slip', () => {
  it('shows the shop, pack, delivery, the per-unit price and how it compares with last time', async () => {
    await open([feliway()])
    const slip = pane().getByRole('group', { name: 'Best real offer' })
    expect(slip).toHaveTextContent('Best real offer')
    expect(slip).toHaveTextContent('✓ checked')
    expect(slip).toHaveTextContent('Zooplus')
    expect(slip).toHaveTextContent('In stock')
    expect(slip).toHaveTextContent('3 × 48 ml')
    expect(slip).toHaveTextContent('free')
    expect(slip).toHaveTextContent('€19,98')
    expect(slip).toHaveTextContent('/vial')
    expect(slip).toHaveTextContent('you pay €59,95')
    expect(slip).toHaveTextContent('9% less than last time')
    expect(within(slip).getByRole('link', { name: /Open shop/ })).toHaveAttribute('href', 'https://zooplus.be/feliway')
  })

  it('says on its own Delivery line that delivery is not shown, and that the total leaves it out', async () => {
    const unknown = { delivery: { kind: 'unknown' as const, cost: null, threshold: null }, delivered: null, group: 'best' as const }
    await open([feliway({ target: { ...target, unit: null }, picks: [offer(11, 'Delta Bikes', 41.75, unknown)] })])
    const slip = pane().getByRole('group', { name: 'Best real offer' })
    expect(slip).toHaveTextContent(/Delivery\s*not shown/)
    expect(slip.textContent).not.toMatch(/delivery not shown/)
    expect(slip).toHaveTextContent(/You pay\s*without delivery\s*€41,75/)
  })

  it('notes a cheaper search price under the slip, never on it', async () => {
    await open([
      feliway({
        target: { ...target, unit: null },
        purchases: [],
        picks: [
          offer(11, 'Zooplus', 20, { group: 'best' }),
          offer(12, 'Petsonic', 18.5, {}, false),
        ],
      }),
    ])
    const slip = pane().getByRole('group', { name: 'Best real offer' })
    expect(slip).toHaveTextContent('Zooplus')
    expect(slip).toHaveTextContent('€20,00')
    expect(slip).toHaveTextContent('First time buying this.')
    expect(pane().getAllByText('≈ €18,50 at Petsonic, price not confirmed at the shop')).toHaveLength(1)
  })
})

describe('Hunt: other shops', () => {
  it('lists exact offers with unknown delivery said, and folds the other groups closed with counts', async () => {
    await open([feliway()])
    const others = pane().getByRole('region', { name: /^Other shops/ })
    expect(others).toHaveTextContent('per vial, delivery in')
    const list = within(within(others).getByRole('list', { name: 'Other shops' }))
    expect(list.getAllByRole('listitem')).toHaveLength(2)
    expect(list.getByText('Bol')).toBeInTheDocument()
    expect(list.getByText('€20,82/vial')).toBeInTheDocument()
    expect(list.getByText('not shown')).toBeInTheDocument()
    expect(list.getAllByRole('listitem')[0]).toHaveTextContent('✓ checked · 6 × 48 ml vial €124,90 · in stock')

    const groups = others.querySelectorAll('details')
    expect(groups).toHaveLength(2)
    for (const g of groups) expect(g).not.toHaveAttribute('open')
    expect(groups[0].querySelector('summary')).toHaveTextContent('Pick-up only or no delivery to Belgium 1')
    expect(groups[1].querySelector('summary')).toHaveTextContent('Not the exact product 2')
  })
})

describe('Hunt: your own delivery cost', () => {
  it('takes what delivery costs from the cart, says you checked it, and Clear brings back the shop page', async () => {
    const { api, user } = await open([feliway()])
    const list = () => within(pane().getByRole('list', { name: 'Other shops' }))
    await user.click(list().getByRole('button', { name: 'Delivery at 24PHARMA' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Delivery from 24PHARMA' }))
    expect(sheet.getByText(/The shop page said: delivery not shown/)).toBeInTheDocument()
    expect(sheet.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument()
    await user.type(sheet.getByRole('textbox', { name: /Delivery cost/ }), '3,95')
    await user.click(sheet.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.writes().at(-1)).toEqual({ method: 'PATCH', path: '/api/picks/13', body: { delivery: 3.95 } }))
    await waitFor(() => expect(list().getByText('€3,95, you checked')).toBeInTheDocument())

    await user.click(list().getByRole('button', { name: 'Delivery at 24PHARMA' }))
    const again = within(await screen.findByRole('dialog', { name: 'Delivery from 24PHARMA' }))
    expect(again.getByRole('textbox', { name: /Delivery cost/ })).toHaveValue('3,95')
    await user.click(again.getByRole('button', { name: 'Clear' }))
    await waitFor(() => expect(api.writes().at(-1)).toEqual({ method: 'PATCH', path: '/api/picks/13', body: { delivery: null } }))
    await waitFor(() => expect(list().getByText('not shown')).toBeInTheDocument())
  })

  it('takes 0 as free, and is offered on the best offer too', async () => {
    const { api, user } = await open([feliway()])
    const slip = pane().getByRole('group', { name: 'Best real offer' })
    await user.click(within(slip).getByRole('button', { name: 'Delivery at Zooplus' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Delivery from Zooplus' }))
    await user.type(sheet.getByRole('textbox', { name: /Delivery cost/ }), '0')
    await user.click(sheet.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.writes().at(-1)).toEqual({ method: 'PATCH', path: '/api/picks/11', body: { delivery: 0 } }))
  })
})

describe('Hunt: buying', () => {
  it('Bought here opens the sheet pre-filled from the offer and the refill guess, and Save posts the purchase', async () => {
    const { api, user } = await open([feliway()])
    const slip = pane().getByRole('group', { name: 'Best real offer' })
    await user.click(within(slip).getByRole('button', { name: 'Bought here' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Bought at Zooplus' }))
    expect(sheet.getByRole('textbox', { name: /You paid/ })).toHaveValue('59,95')
    expect(sheet.getByRole('button', { name: /Yes, it's a refill/ })).toHaveAttribute('aria-pressed', 'true')
    expect(sheet.getByRole('button', { name: /No, one-off/ })).toHaveAttribute('aria-pressed', 'false')
    await user.click(sheet.getByRole('button', { name: 'Save purchase' }))
    await waitFor(() =>
      expect(api.writes()).toEqual([
        { method: 'POST', path: '/api/ideas/1/purchases', body: { pickId: 11, quantity: 1, paid: 59.95, refill: true } },
      ]),
    )
    expect(await pane().findByText('Covered')).toBeInTheDocument()
  })

  it('a covered hunt shows what you bought, Running low and You paid; Running low queues a hunt', async () => {
    const bought: Purchase = { ...lastTime, id: 10, at: '2026-11-12T08:14:00.000Z', paid: 59.95, perUnit: 19.98 }
    // The older one was bought when the target was another size: it keeps its own.
    const { api, user } = await open([feliway({ list: 'bought', purchases: [bought, { ...lastTime, variant: '30 ml vial' }] })])
    expect(pane().getByText('Covered')).toBeInTheDocument()
    expect(pane().getByText('since 12 Nov')).toBeInTheDocument()
    expect(pane().queryByRole('group', { name: 'Best real offer' })).not.toBeInTheDocument()
    const paid = within(pane().getByRole('region', { name: 'You paid' }))
    expect(paid.getAllByRole('listitem')).toHaveLength(2)
    expect(paid.getByText('12 Nov · Zooplus · 3 × 48 ml vial')).toBeInTheDocument()
    expect(paid.getByText(/Zooplus · 3 × 30 ml vial$/)).toBeInTheDocument()
    expect(paid.getByText('€21,95/vial')).toBeInTheDocument()

    await user.click(pane().getByRole('button', { name: 'Running low' }))
    expect(api.writes()).toEqual([{ method: 'POST', path: '/api/ideas/1/running-low', body: undefined }])
    expect(await pane().findByRole('region', { name: 'Hunt is queued' })).toBeInTheDocument()
  })
})

describe('Hunt: moving a bought idea to the Pantry', () => {
  it('an Explore buy moves to the Pantry and shows what was bought', async () => {
    const boughtPick = { title: 'Feliway Friends navulling 48 ml', shop: 'Zooplus', url: 'https://zooplus.be/f', price: 21.95, at: '2026-10-02T09:00:00.000Z' }
    const { api, user } = await open([
      idea({ id: 1, text: 'Feliway Friends refill', status: 'done', list: 'bought', bought: boughtPick, picks: [pick({ id: 1, round: 1 })] }),
    ])
    await user.click(pane().getByRole('button', { name: "It's a refill: move to Pantry" }))
    expect(api.writes()).toEqual([{ method: 'POST', path: '/api/ideas/1/pantry', body: undefined }])
    expect(await pane().findByText('Covered')).toBeInTheDocument()
    expect(pane().getByText('since 2 Oct')).toBeInTheDocument()
    expect(pane().getByRole('region', { name: 'Covered' })).toHaveTextContent('You bought Feliway Friends navulling 48 ml at Zooplus.')
    expect(pane().getByRole('button', { name: 'Running low' })).toBeInTheDocument()
    expect(pane().queryByRole('button', { name: /move to Pantry/ })).not.toBeInTheDocument()
  })
})

describe('Hunt: the mode switch', () => {
  it('switches to Explore to show the deck, with the offers under Earlier hunts, and Hunt this one starts a hunt from a pick', async () => {
    const explorePick = pick({ id: 1, round: 1, title: 'Feliway Friends starter kit' })
    const { api, user } = await open([feliway({ picks: [...offers, explorePick] })])
    // In Hunt, the Explore round folds away.
    expect(pane().getByRole('button', { name: /^Round 1/ })).toHaveAttribute('aria-expanded', 'false')

    await user.click(within(pane().getByRole('group', { name: 'Mode' })).getByRole('button', { name: 'Explore' }))
    expect(await pane().findByRole('article', { name: 'Pick 1 of 1' })).toBeInTheDocument()
    expect(pane().getByRole('region', { name: 'Earlier hunts' })).toBeInTheDocument()
    expect(pane().queryByRole('group', { name: 'Best real offer' })).not.toBeInTheDocument()

    await user.click(pane().getByRole('button', { name: 'Hunt this one' }))
    expect(api.writes()).toEqual([
      { method: 'PATCH', path: '/api/ideas/1', body: { mode: 'explore' } },
      { method: 'POST', path: '/api/ideas/1/hunt', body: { pickId: 1 } },
    ])
    expect(await pane().findByRole('group', { name: 'Best real offer' })).toBeInTheDocument()
  })

  it('shows the hunt step while hunting', async () => {
    await open(
      [feliway({ status: 'researching' })],
      status({ running: true, current: { ideaId: 1, step: 'looking for every shop that sells it' } }),
    )
    const card = pane().getByRole('region', { name: 'Hunting' })
    expect(card).toHaveTextContent('looking for every shop that sells it…')
    expect(within(pane().getByRole('group', { name: 'Mode' })).getByRole('button', { name: 'Explore' })).toBeDisabled()
  })
})

describe('Hunt: partner deals', () => {
  it('shows the price after the partner discount and links through the partner page', async () => {
    const partner = { program: 'Viking Deals', percent: 2, percentMax: 2, scope: 'All purchases', until: '2026-11-30', link: 'https://mobilevikings.be/en/viking-deals/partners/zooplus/' }
    const [best, ...rest] = offers
    const withDeal = { ...best!, suppliers: best!.suppliers.map((s) => ({ ...s, partner })) }
    await open([feliway({ picks: [withDeal, ...rest] })])
    const slip = pane().getByRole('group', { name: 'Best real offer' })
    expect(slip).toHaveTextContent('≈ € 58,75 after Viking Deals · 2% back on all purchases, until 30 Nov')
    expect(within(slip).getByRole('link', { name: /Open via Viking Deals/ })).toHaveAttribute('href', partner.link)
    expect(pane().getAllByRole('link', { name: /Open via/ })).toHaveLength(1)
  })

  it('counts the discount on every item bought, not on delivery', async () => {
    const partner = { program: 'Viking Deals', percent: 5, percentMax: 5, scope: null, until: null, link: 'https://partner.example/x' }
    const deal = (o: Pick) => ({ ...o, suppliers: o.suppliers.map((s) => ({ ...s, partner })) })
    await open([
      feliway({
        target: { product: 'Illy coffee beans', variant: '250g tin', condition: 'new', exclude: [], unit: null, quantity: 12 },
        picks: [
          deal(offer(21, 'Cafe du Jour', 6.59, { delivery: { kind: 'paid', cost: 5, threshold: null }, delivered: 84.08, perUnit: 7.01, group: 'best' })),
          deal(offer(22, 'Koffiehuis', 7, { delivery: { kind: 'unknown', cost: null, threshold: null }, delivered: null, perUnit: null, bulk: [{ min: 6, each: 6.75, percentOff: null }] })),
        ],
      }),
    ])
    // 12 × 6,59 = 79,08; 5% of that is 3,95.
    expect(pane().getByRole('group', { name: 'Best real offer' })).toHaveTextContent('≈ € 80,13 after Viking Deals')
    // 12 × 6,75 = 81, delivery not known.
    expect(pane().getByRole('list', { name: 'Other shops' })).toHaveTextContent('≈ € 76,95 after Viking Deals')
  })
})

describe('Hunt: buying several at once', () => {
  const freeOver75 = { kind: 'free_over' as const, cost: 5.95, threshold: 75 }
  const coffee = (over: Partial<Idea> = {}) =>
    feliway({
      purchases: [],
      target: { product: 'Illy coffee beans', variant: '250g tin', condition: 'new', exclude: [], unit: null },
      picks: [
        offer(21, 'Cafe du Jour', 6.59, { delivery: freeOver75, delivered: 12.54, perUnit: null, group: 'best' }),
        offer(22, 'Bulkshop', 7.5, { delivery: freeOver75, delivered: 13.45, perUnit: null, bulk: [{ min: 6, each: null, percentOff: 10 }] }),
      ],
      ...over,
    })

  it('shows how many make delivery free, and bulk prices', async () => {
    await open([coffee()])
    const slip = within(pane().getByRole('group', { name: 'Best real offer' }))
    expect(slip.getByText('Buy 12 for free delivery · €6,59 each')).toBeInTheDocument()
    // 6 at €6,75 each is €40,50; 12 is €81.
    expect(pane().getByText('Buy 12 for free delivery · €6,75 each · Bulk price: 6+ €6,75 each')).toBeInTheDocument()
  })

  it('prices a set quantity on the slip and drops the hint', async () => {
    await open([coffee({ target: { ...coffee().target!, quantity: 12 }, picks: [offer(21, 'Cafe du Jour', 6.59, { delivery: freeOver75, delivered: 79.08, perUnit: 6.59, group: 'best' })] })])
    const slip = within(pane().getByRole('group', { name: 'Best real offer' }))
    expect(slip.getByText('12 × €6,59')).toBeInTheDocument()
    expect(slip.getByText(/free over/)).toHaveTextContent('✓')
    expect(slip.queryByText(/for free delivery/)).not.toBeInTheDocument()
    expect(pane().getByText(/Buying 12 at once/)).toBeInTheDocument()
  })

  it('pre-fills the free-delivery quantity in the purchase, and the paid amount follows it', async () => {
    const { api, user } = await open([coffee()])
    const slip = pane().getByRole('group', { name: 'Best real offer' })
    await user.click(within(slip).getByRole('button', { name: 'Bought here' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Bought at Cafe du Jour' }))
    const count = sheet.getByRole('textbox', { name: 'How many you bought' })
    expect(count).toHaveValue('12')
    expect(sheet.getByRole('textbox', { name: /You paid/ })).toHaveValue('79,08')
    await user.clear(count)
    await user.type(count, '6')
    expect(sheet.getByRole('textbox', { name: /You paid/ })).toHaveValue('45,49')
    await user.click(sheet.getByRole('button', { name: 'Save purchase' }))
    await waitFor(() =>
      expect(api.writes()).toEqual([
        { method: 'POST', path: '/api/ideas/1/purchases', body: { pickId: 21, quantity: 6, paid: 45.49, refill: true } },
      ]),
    )
  })

  it('sets the quantity in the target editor', async () => {
    const { api, user } = await open([coffee()])
    await user.click(pane().getByRole('button', { name: /Edit target/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Edit target' }))
    await user.type(sheet.getByRole('textbox', { name: /How many at once/ }), '12')
    await user.click(sheet.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(api.writes().at(-1)?.body).toMatchObject({ target: { quantity: 12 } }))
  })
})
