import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Clock, Heart, ShoppingBasket, Search } from 'lucide-react'
import { Button } from '../common/Button'
import { featured, suggestRecipes } from '../../utils/recipes'
import { addGroceries, inStock } from '../../utils/shopping'
import { useKitchen } from './useKitchen'
import { GenerateRecipe } from './GenerateRecipe'

const key = 'fruiq.favourites.local'

// Each row of the recipe photograph contains four equally sized dishes.
const dishes = ['Tomato rice', 'Tomato chutney', 'Cucumber raita', 'Banana shake',
    'Banana dosa', 'Apple cinnamon oats', 'Mint watermelon cooler', 'Pineapple salsa',
    'Strawberry grape bowl', 'Orange carrot salad', 'Aloo palak', 'Carrot poha']

function DishPhoto({ name }: { name: string }) {
    const hero = featured.indexOf(name)
    if (hero >= 0) return <div className={'dish dish-' + hero} />
    const index = dishes.indexOf(name)
    if (index < 0) return null
    const x = [0.4, 33.45, 66.55, 99.6][index % 4]
    const y = [11.4, 50, 88.6][Math.floor(index / 4)]
    return <div className="dish recipe-photo" style={{backgroundPosition: x + '% ' + y + '%'}} />
}

export function Recipes() {
    const { data, today, save, setError, error } = useKitchen()
    const [params] = useSearchParams()
    const dish = params.get('dish')
    const [favourites, setFavourites] = useState<string[]>(() => {
        try {
            const list = JSON.parse(localStorage.getItem(key) ?? '[]')
            return Array.isArray(list) ? list : []
        } catch { return [] }
    })
    const [quick, setQuick] = useState(false)
    const [savedOnly, setSavedOnly] = useState(false)
    const [inFridge, setInFridge] = useState(false)
    const [search, setSearch] = useState('')
    const [message, setMessage] = useState('')
    if (!data) return <div className="wrap content-page" role="alert">Could not read your fridge. Check browser storage and reload.</div>

    const results = suggestRecipes(data.items, today, favourites, quick ? 10 : Infinity, true)
        .filter(recipe => (!savedOnly || favourites.includes(recipe.name)) && (!inFridge || recipe.matched.length > 0)
            && [recipe.name, ...recipe.ingredients].some(text => text.toLowerCase().includes(search.trim().toLowerCase())))
        .sort((a, b) => {
            if (a.name === dish || b.name === dish) return Number(b.name === dish) - Number(a.name === dish)
            if (a.matched.length || b.matched.length) return 0
            return Number(featured.includes(b.name)) - Number(featured.includes(a.name))
        })

    function toggle(name: string) {
        const next = favourites.includes(name) ? favourites.filter(n => n !== name) : [...favourites, name]
        try {
            localStorage.setItem(key, JSON.stringify(next))
            setFavourites(next)
        } catch { setError('Could not save favourites on this device.') }
    }

    return <div className="wrap content-page recipe-page">
        <div className="page-heading">
            <div>
                <h1>Recipes</h1>
                <p>{data.items.length ? 'Recipes that use your fridge items come first. Check condition and quantities before cooking.'
                    : 'Browse all recipes or add ingredients to My Fridge for personal suggestions.'}</p>
            </div>
            <Link className="action secondary-action" to="/fridge?view=shopping"><ShoppingBasket size={18}/>Shopping list</Link>
        </div>
        <GenerateRecipe />
        <div className="recipe-controls">
            <label><Search size={18} /><input type="search" placeholder="Search recipes or ingredients" aria-label="Search recipes" value={search} onChange={e => setSearch(e.target.value)} /></label>
            <button aria-pressed={inFridge} onClick={() => setInFridge(!inFridge)}>From my fridge</button>
            <button aria-pressed={quick} onClick={() => setQuick(!quick)}>10 minutes or less</button>
            <button aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}><Heart size={15}/>Favourites</button>
        </div>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {message && <p role="status" className="mb-3 text-sm font-medium text-emerald-800">{message}</p>}
        {!results.length && <div className="rounded-2xl border bg-card p-6">No matches. Try another ingredient, clear a filter or <Link to="/fridge" className="underline">update your fridge</Link>.</div>}
        <div className="recipe-grid">
            {results.map(recipe => {
                const favourite = favourites.includes(recipe.name)
                const missing = recipe.missing.filter(name => !inStock(data.shopping, name))
                return <article key={recipe.name} className="recipe-card">
                    <DishPhoto name={recipe.name} />
                    <div className="recipe-body">
                        <div className="flex justify-between items-start gap-2">
                            <div>
                                <span className="cook-time"><Clock size={15} />{recipe.minutes} min</span>
                                <h2>{recipe.name}</h2>
                            </div>
                            <Button variant="ghost" size="icon" aria-pressed={favourite}
                                aria-label={(favourite ? 'Unfavourite ' : 'Favourite ') + recipe.name}
                                onClick={() => toggle(recipe.name)}><Heart size={20} className={favourite ? 'fill-rose-500 text-rose-500' : ''} /></Button>
                        </div>
                        {recipe.priority.length > 0 && <p className="text-amber-800">Check first · {recipe.priority.join(', ')}</p>}
                        {!!recipe.matched.length && <p>On hand · {recipe.matched.join(', ')}</p>}
                        <p className="text-muted-foreground">{recipe.missing.length ? (recipe.matched.length ? 'Still needed · ' : '') + recipe.missing.join(', ') : 'All ingredients listed in your fridge'}</p>
                        <details open={recipe.name === dish}>
                            <summary className="cursor-pointer font-semibold">How to make it</summary>
                            <p className="mt-2 leading-relaxed">{recipe.steps}</p>
                        </details>
                        {recipe.missing.length > 0 && <Button variant="outline" size="sm" className="gap-2 mt-auto self-start rounded-xl" disabled={!missing.length}
                            aria-label={'Add missing for ' + recipe.name}
                            onClick={() => save({ shopping: addGroceries(data.shopping, missing) }, () =>
                                setMessage('Added to shopping · ' + missing.join(', ')))}>
                            <ShoppingBasket size={16} />{missing.length ? 'Add missing to shopping' : 'On shopping list'}
                        </Button>}
                    </div>
                </article>
            })}
        </div>
    </div>
}
