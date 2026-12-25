import { type FridgeItem, validItem } from './fridge'

export type Outcome = FridgeItem & {
    kind: 'used' | 'saved' | 'discarded'
    date: string
    paise: number
}
interface Inventory { items: FridgeItem[], history: Outcome[] }

export function valueInPaise(value: string) {
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(value.trim())) return null
    const [rupees, fraction = ''] = value.trim().split('.')
    return Number(rupees) * 100 + Number(fraction.padEnd(2, '0'))
}

export function validOutcome(entry: Outcome) {
    return validItem(entry) && ['used', 'saved', 'discarded'].includes(entry.kind) &&
        !!entry.date && validItem({ ...entry, checkOn: entry.date }) &&
        Number.isSafeInteger(entry.paise) && entry.paise >= 0 && entry.paise < 1e9 &&
        (entry.kind === 'saved' || entry.paise === 0)
}

export function logOutcome(data: Inventory, id: string, kind: Outcome['kind'], quantity: number, paise: number, date: string) {
    const item = data.items.find(row => row.id === id)
    if (!item || quantity > item.quantity) return data
    const outcome = { ...item, quantity, kind, paise, date }
    if (!validOutcome(outcome)) return data
    const items = data.items.map(row => row.id === id ? { ...row, quantity: row.quantity - quantity } : row)
        .filter(row => row.quantity > 0)
    return { ...data, items, history: [outcome, ...data.history] }
}

export function undoOutcome(data: Inventory) {
    if (!data.history.length) return data
    const [last, ...history] = data.history
    const { id, name, quantity, checkOn } = last
    const current = data.items.find(row => row.id === id)
    if (current && (current.name !== name || current.checkOn !== checkOn)) return data
    const items = current
        ? data.items.map(row => row.id === id ? { ...row, quantity: row.quantity + quantity } : row)
        : [...data.items, { id, name, quantity, checkOn }]
    return { ...data, history, items }
}

export function totals(history: Outcome[], month = '') {
    const result = { used: 0, saved: 0, discarded: 0, paise: 0 }
    for (const entry of history) {
        if (!entry.date.startsWith(month)) continue
        if (entry.kind === 'discarded') result.discarded += entry.quantity
        else result.used += entry.quantity
        if (entry.kind === 'saved') {
            result.saved += entry.quantity
            result.paise += entry.paise
        }
    }
    return result
}

export function money(paise: number) {
    return (paise / 100).toLocaleString('en-IN', { style: 'currency', currency: 'INR' })
}
