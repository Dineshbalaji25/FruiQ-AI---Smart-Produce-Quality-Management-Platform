import type { FridgeItem } from './fridge'

const aliases = new Map(Object.entries({
    tomatoes: 'tomato', potatoes: 'potato', mangoes: 'mango', strawberries: 'strawberry',
    bananas: 'banana', apples: 'apple', cucumbers: 'cucumber', grapes: 'grape', oranges: 'orange',
    lemons: 'lemon', limes: 'lime', pineapples: 'pineapple', avocados: 'avocado',
    watermelons: 'watermelon', onions: 'onion', carrots: 'carrot', chillies: 'chilli',
    cilantro: 'coriander', palak: 'spinach', aloo: 'potato', dahi: 'curd', yoghurt: 'curd', yogurt: 'curd',
}))

export function ingredient(name: string) {
    const key = name.trim().toLowerCase().replace(/\s+/g, ' ')
    return aliases.get(key) ?? key
}

interface Recipe {
    name: string
    minutes: number
    ingredients: string[]
    steps: string
}

export const featured = ['Avocado toast', 'Mango lassi', 'Kachumber salad']

export const recipes: Recipe[] = [
    { name: 'Tomato rice', minutes: 18, ingredients: ['Tomato', 'Rice', 'Onion', 'Cumin'],
        steps: 'Sauté half a sliced onion and a pinch of cumin in oil. Stir in two diced tomatoes and salt. Cook until soft, then toss with one cup of hot cooked rice.' },
    { name: 'Tomato chutney', minutes: 15, ingredients: ['Tomato', 'Garlic', 'Chilli'],
        steps: 'Sauté one garlic clove and a chilli. Add two chopped tomatoes and a pinch of salt. Simmer until thick, cool slightly and mash.' },
    { name: 'Cucumber raita', minutes: 7, ingredients: ['Cucumber', 'Curd', 'Cumin'],
        steps: 'Grate half a cucumber and squeeze out excess water. Stir into a cup of plain curd with toasted cumin and salt.' },
    { name: 'Banana shake', minutes: 5, ingredients: ['Banana', 'Milk'],
        steps: 'Peel and slice one banana. Blend with a cup of chilled milk until smooth.' },
    { name: 'Banana dosa', minutes: 15, ingredients: ['Banana', 'Rice flour', 'Milk'],
        steps: 'Mash one banana with half a cup of rice flour. Add milk to make a pourable batter. Spread small rounds on an oiled pan and cook both sides until golden and set.' },
    { name: 'Mango lassi', minutes: 5, ingredients: ['Mango', 'Curd'],
        steps: 'Blend the flesh of one mango with a cup of plain curd. Thin with cold water to taste.' },
    { name: 'Apple cinnamon oats', minutes: 10, ingredients: ['Apple', 'Oats', 'Cinnamon'],
        steps: 'Dice one apple. Simmer with half a cup of rolled oats, one cup of water and a pinch of cinnamon until tender.' },
    { name: 'Mint watermelon cooler', minutes: 5, ingredients: ['Watermelon', 'Mint', 'Lime'],
        steps: 'Blend two cups of seedless watermelon with four mint leaves. Squeeze in half a lime and stir.' },
    { name: 'Pineapple salsa', minutes: 10, ingredients: ['Pineapple', 'Onion', 'Coriander', 'Lime'],
        steps: 'Finely dice a cup of pineapple with a quarter onion. Toss with chopped coriander, lime juice and a pinch of salt.' },
    { name: 'Strawberry grape bowl', minutes: 5, ingredients: ['Strawberry', 'Grapes', 'Curd'],
        steps: 'Slice half a cup of strawberries and quarter a handful of grapes. Spoon over a cup of plain curd.' },
    { name: 'Avocado toast', minutes: 8, ingredients: ['Avocado', 'Bread', 'Lemon'],
        steps: 'Toast two slices of bread. Mash half an avocado with lemon juice and salt, then spread on the toast.' },
    { name: 'Orange carrot salad', minutes: 8, ingredients: ['Orange', 'Carrot', 'Mint'],
        steps: 'Segment an orange over a bowl to catch the juice. Toss with a grated carrot and a few torn mint leaves.' },
    { name: 'Aloo palak', minutes: 25, ingredients: ['Potato', 'Spinach', 'Garlic', 'Cumin'],
        steps: 'Sauté cumin and minced garlic in oil. Add two diced potatoes, salt and a splash of water. Cover and cook until tender. Stir in two handfuls of spinach until wilted.' },
    { name: 'Carrot poha', minutes: 15, ingredients: ['Carrot', 'Poha', 'Onion', 'Lemon'],
        steps: 'Rinse a cup of thick poha and drain. Sauté half an onion and a grated carrot. Fold in the poha, season with salt and steam until soft. Finish with lemon juice.' },
    { name: 'Kachumber salad', minutes: 8, ingredients: ['Cucumber', 'Tomato', 'Onion', 'Lemon'],
        steps: 'Dice a cucumber, a tomato and half an onion. Toss with lemon juice and a pinch of salt just before serving.' },
]

// Content-based recommendation using cosine similarity to the user's favourite
// ingredient profile. Each ingredient counts once regardless of batch count.
export function suggestRecipes(items: FridgeItem[], today: string, favourites: string[] = [], maxMinutes = Infinity, includeAll = false) {
    const available = new Set(items.map(item => ingredient(item.name)))
    const due = new Set(items.filter(item => item.checkOn && item.checkOn <= today).map(item => ingredient(item.name)))
    const profile = new Map<string, number>()
    for (const recipe of recipes.filter(r => favourites.includes(r.name))) {
        for (const name of recipe.ingredients) profile.set(name, (profile.get(name) ?? 0) + 1)
    }
    const norm = Math.hypot(...profile.values()) || 1
    return recipes.filter(recipe => recipe.minutes <= maxMinutes).map(recipe => {
        const matched = recipe.ingredients.filter(name => available.has(ingredient(name)))
        const missing = recipe.ingredients.filter(name => !available.has(ingredient(name)))
        const priority = matched.filter(name => due.has(ingredient(name)))
        const similarity = recipe.ingredients.reduce((sum, name) => sum + (profile.get(name) ?? 0), 0)
            / (norm * Math.sqrt(recipe.ingredients.length))
        const score = priority.length * 2 + matched.length / recipe.ingredients.length + 0.6 * similarity
        return { ...recipe, matched, missing, priority, score }
    }).filter(recipe => includeAll || recipe.matched.length).sort((a, b) => b.score - a.score || a.minutes - b.minutes)
}
