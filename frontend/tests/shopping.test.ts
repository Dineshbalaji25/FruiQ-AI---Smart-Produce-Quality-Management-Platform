import { expect, it } from 'vitest'
import { addGroceries, buyItem, inStock } from '../src/utils/shopping'

const fridge = [{ id: 'a', name: 'Tomato', quantity: 3, checkOn: '' }]

it('warns about existing supplies and avoids repeats and plural duplicates in recipe lists', () => {
    const list = addGroceries([], ['Potato', 'Potatoes', 'Apple', '  ', ' apple '])
    expect(list.map(i => i.name)).toEqual(['Potato', 'Apple'])
    expect(addGroceries(list, ['potato'])).toEqual(list)
    expect(inStock(fridge, ' Tomatoes ')).toBe(3)
    expect(inStock(fridge, 'Tomato paste')).toBe(0)
})

it('marks purchases complete, adding a new batch to the fridge exactly once', () => {
    const shopping = addGroceries([], ['Tomatoes'], 4)
    const bought = buyItem({ items: fridge, shopping }, shopping[0].id)
    expect(bought.items).toHaveLength(2)
    expect(inStock(bought.items, 'tomato')).toBe(7)
    expect(bought.shopping).toEqual([])
    expect(buyItem(bought, shopping[0].id)).toEqual(bought)
    expect(addGroceries([], ['Apple'], -1)).toEqual([])
})
