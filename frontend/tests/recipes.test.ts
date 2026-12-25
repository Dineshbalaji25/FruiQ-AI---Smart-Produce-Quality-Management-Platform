import { expect, it } from 'vitest'
import { suggestRecipes, ingredient, recipes } from '../src/utils/recipes'

const item = (name: string, checkOn = '') => ({name, checkOn, quantity: 1, id: name})

it('matches whole ingredients across common spelling and plural variants', () => {
    expect(ingredient(' Tomatoes  ')).toBe('tomato')
    expect(ingredient('Curd')).toBe(ingredient('Yogurt'))
    expect(ingredient('Grapes')).toBe(ingredient('Grape'))
    expect(ingredient('Pineapple')).not.toBe(ingredient('Apple'))
})

it('recommends meals using items due first, explains missing ingredients and supports a quick filter', () => {
    const fridge = [item('Bananas'), item('Milk'), item('Tomatoes', '2026-01-02')]
    const results = suggestRecipes(fridge, '2026-01-02')
    expect(results[0].matched).toContain('Tomato')
    expect(results[0].missing.length).toBeGreaterThan(0)
    expect(results.every(r => r.matched.length && r.steps.length)).toBe(true)
    const quick = suggestRecipes(fridge, '2026-01-02', [], 10)
    expect(quick.every(r => r.minutes <= 10)).toBe(true)
    expect(quick.some(r => r.missing.length === 0)).toBe(true)
    expect(suggestRecipes([], '2026-01-02')).toEqual([])
})

it('learns a preference for similar recipes from favourites without duplicating purchases', () => {
    const list = [item('Tomato'), item('Tomatoes'), item('Cucumber')]
    const baseline = suggestRecipes(list, '2026-01-02')
    const favourite = recipes.find(r => r.name === 'Tomato rice')!
    const learned = suggestRecipes(list, '2026-01-02', [favourite.name])
    const score = (results: typeof baseline) => results.find(r => r.name === 'Tomato chutney')!.score
    expect(score(learned)).toBeGreaterThan(score(baseline))
    expect(learned.find(r => r.name === favourite.name)?.matched).toEqual(['Tomato'])
})

it('makes the catalogue available even when the fridge is empty', () => {
    const catalogue = suggestRecipes([], '2026-12-25', [], Infinity, true)
    expect(catalogue).toHaveLength(15)
    expect(catalogue.every(r => !r.matched.length && r.missing.length)).toBe(true)
})
