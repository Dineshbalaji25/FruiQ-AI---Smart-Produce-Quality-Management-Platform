import type { FridgeItem } from './fridge'
import { ingredient } from './recipes'

export type Grocery = Omit<FridgeItem, 'checkOn'>

export function newId() {
    return crypto.getRandomValues(new Uint32Array(4)).join('-')
}

export function inStock(items: Grocery[], name: string) {
    const target = ingredient(name)
    return items.reduce((sum, item) => sum + (ingredient(item.name) === target ? item.quantity : 0), 0)
}

export function addGroceries(current: Grocery[], names: string[], quantity = 1) {
    if (!Number.isSafeInteger(quantity) || quantity <= 0) return current
    const shopping = [...current]
    for (const raw of names) {
        const name = raw.trim()
        if (name && name.length <= 60 && !inStock(shopping, name)) {
            shopping.push({ id: newId(), name, quantity })
        }
    }
    return shopping
}

export function buyItem(kitchen: { items: FridgeItem[], shopping: Grocery[] }, id: string) {
    const purchase = kitchen.shopping.find(entry => entry.id === id)
    if (!purchase) return kitchen
    return {
        ...kitchen,
        items: [...kitchen.items, { ...purchase, checkOn: '' }],
        shopping: kitchen.shopping.filter(entry => entry.id !== id),
    }
}
