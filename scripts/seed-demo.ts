// Copyright © 2026 Bram Van Den Ackerveken (https://github.com/ackervekenbm)
// SPDX-License-Identifier: AGPL-3.0-or-later

// Fills a data folder with made-up ideas for the README screenshots:
//   npx tsx scripts/seed-demo.ts <folder>
// Shops and products are invented; .example addresses lead nowhere.
import { completeIdea, createIdea, listIdeas, openDb, reactToPick, recordPurchase } from '../src/server/db'
import type { FinalPick } from '../src/types'

const dir = process.argv[2]
if (!dir) throw new Error('Usage: npx tsx scripts/seed-demo.ts <data folder>')
const db = openDb(dir)

const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000)

type Demo = [title: string, shop: string, price: number, why: string, caveat: string, image: string, other?: [string, number]]

function pick([title, shop, price, why, caveat, image, other]: Demo, i: number): FinalPick {
  const url = `https://${shop.toLowerCase().replace(/\W/g, '')}.example/${image}-${i + 1}`
  return {
    rank: i + 1, title, shop, url, price, why, caveat,
    image: `https://photos.example/${image}-${i + 1}.svg`,
    rating: { value: 4.6 - i * 0.2, count: 214 - i * 61 },
    sourceUrls: [url],
    suppliers: [
      { shop, url, price, availability: 'in_stock', checked: true },
      ...(other ? [{ shop: other[0], url: `https://${other[0].toLowerCase()}.example/${image}`, price: other[1], availability: 'in_stock' as const, checked: true }] : []),
    ],
  }
}

function idea(text: string, budget: number | null, title: string, summary: string, mustHaves: string[], avoid: string[], hours: number, picks: Demo[]): number {
  const id = createIdea(db, { text, budget })
  completeIdea(db, id, { brief: { title, preferences: { summary, mustHaves, avoid, likes: [] } }, picks: picks.map(pick) }, hoursAgo(hours))
  return id
}

const mill = idea('a pepper mill that actually grinds coarse', 45, 'Coarse pepper mill', 'A sturdy pepper mill with a real coarse setting.', ['adjustable grind'], ['electric'], 400, [
  ['Oak pepper mill, 18 cm', 'Kookhoek', 34.5, 'Steel burr with six settings, from fine to steak-coarse.', 'Only comes in light oak.', 'mill'],
])
const bought = listIdeas(db).find((i) => i.id === mill)!
recordPurchase(db, mill, { pickId: bought.picks[0].id, paid: 34.5, refill: false }, hoursAgo(300))

idea('warm slippers, washable', 50, 'Washable wool slippers', 'Warm slippers that survive the washing machine.', ['washable', 'closed heel'], ['synthetic lining'], 52, [
  ['Felted wool slippers, closed heel', 'Sloffenhuis', 44.95, 'Wool felt you can wash at 30 °C, with a rubber sole.', 'Runs half a size small.', 'slipper'],
  ['Boiled wool house shoes', 'Warmvoet', 39, 'Thicker sole, so fine on a cold tile floor.', 'Hand wash only.', 'slipper'],
])
idea('kettle with temperature control for green tea', 80, 'Kettle with temperature control', 'A quiet kettle that holds 70 to 80 °C.', ['holds a temperature'], ['plastic inside'], 27, [
  ['Steel kettle 1 L, 5 temperatures', 'Theekast', 69.99, 'Holds 70, 80, 90 or 95 °C for half an hour; all steel inside.', 'The base beeps, and you cannot turn that off.', 'kettle'],
  ['Gooseneck kettle 0.8 L', 'Kookhoek', 78.5, 'Set it to the degree and pour slowly.', 'Small: about three cups.', 'kettle'],
])
const lamp = idea('a warm desk lamp that does not flicker', 90, 'Flicker-free desk lamp', 'A dimmable desk lamp with warm light, for evenings at the desk.', ['no flicker', 'dimmable', 'warm light'], ['touch controls'], 3, [
  ['Arc desk lamp, 2700 K, dimmable', 'Lichtwinkel', 74.9, 'Flicker-free down to 5%, with a real dial instead of a touch button.', 'The arm reaches 45 cm, so not across a deep desk.', 'lamp', ['Bureaubest', 79]],
  ['Clamp lamp with long arm', 'Bureaubest', 62, 'Clamps to the desk edge and reaches 80 cm.', 'Dims in four steps only.', 'lamp'],
  ['Small dome lamp', 'Huisraad', 49.95, 'The warmest light of the three, and the cheapest.', 'Better for a corner than for reading.', 'lamp'],
])
const picks = listIdeas(db).find((i) => i.id === lamp)!.picks
reactToPick(db, picks[1].id, { reaction: 'maybe' })
db.close()
