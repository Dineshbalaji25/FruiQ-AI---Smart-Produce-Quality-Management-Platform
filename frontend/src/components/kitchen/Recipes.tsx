import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Clock, Heart, ShoppingBasket, Search, X } from 'lucide-react'
import { Button } from '../common/Button'
import { featured, suggestRecipes } from '../../utils/recipes'
import { addGroceries, inStock } from '../../utils/shopping'
import { useKitchen } from './useKitchen'
import { GenerateRecipe } from './GenerateRecipe'
import { useKitchenRequest } from './useKitchenRequest'

interface SearchedRecipe {
    provider: string
    name: string
    minutes: number
    ingredients: string[]
    steps: string[]
}

const languages = ['English', 'Hindi', 'Kannada', 'Tamil', 'Telugu', 'Malayalam']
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
    const [language, setLanguage] = useState('English')
    const [message, setMessage] = useState('')
    const onlineSearch = useKitchenRequest<SearchedRecipe>()
    if (!data) return <div className="wrap content-page" role="alert">Could not read your fridge. Check browser storage and reload.</div>

    const trimmedSearch = search.trim()
    const missingSearched = onlineSearch.result?.ingredients.filter(
        name => !inStock(data.items, name) && !inStock(data.shopping, name)
    ) ?? []

    function findAnyRecipe() {
        if (!trimmedSearch || onlineSearch.pending) return
        onlineSearch.submit('recipe', { query: trimmedSearch, language }, 35000)
    }

    const results = suggestRecipes(data.items, today, favourites, quick ? 10 : Infinity, true)
        .filter(recipe => (!savedOnly || favourites.includes(recipe.name)) && (!inFridge || recipe.matched.length > 0)
            && [recipe.name, ...recipe.ingredients].some(text => text.toLowerCase().includes(trimmedSearch.toLowerCase())))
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
        <form className="recipe-controls" onSubmit={e => { e.preventDefault(); findAnyRecipe() }}>
            <label><Search size={18} /><input type="search" placeholder="Search any recipe or ingredient" aria-label="Search recipes" value={search} onChange={e => setSearch(e.target.value)} /></label>
            <select aria-label="Recipe search language" disabled={onlineSearch.pending} className="rounded-lg border bg-background px-2.5 py-2 text-sm"
                value={language} onChange={e => setLanguage(e.target.value)}>
                {languages.map(lang => <option key={lang}>{lang}</option>)}
            </select>
            <Button type="submit" size="sm" disabled={onlineSearch.pending || !trimmedSearch}>
                {onlineSearch.pending ? 'Searching…' : 'Find recipe'}
            </Button>
            <button type="button" aria-pressed={inFridge} onClick={() => setInFridge(!inFridge)}>From my fridge</button>
            <button type="button" aria-pressed={quick} onClick={() => setQuick(!quick)}>10 minutes or less</button>
            <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)}><Heart size={15}/>Favourites</button>
        </form>
        {onlineSearch.error && <p role="alert" className="mb-3 text-sm text-red-700">{onlineSearch.error}</p>}
        {onlineSearch.result && <article className="mb-5 rounded-2xl border bg-emerald-50 text-emerald-950 p-5 space-y-3 break-words" aria-live="polite">
            <div className="flex justify-between items-start gap-2">
                <div>
                    <p className="text-xs font-medium">Found by {onlineSearch.result.provider} · {onlineSearch.result.minutes} min</p>
                    <h2 className="font-bold text-xl">{onlineSearch.result.name}</h2>
                </div>
                <Button variant="ghost" size="icon" aria-label="Clear recipe result" onClick={() => onlineSearch.setResult(null)}>
                    <X size={18} />
                </Button>
            </div>
            <p className="text-sm">{onlineSearch.result.ingredients.join(', ')}</p>
            <ol className="list-decimal pl-5 space-y-2 text-sm leading-relaxed">
                {onlineSearch.result.steps.map((step, index) => <li key={index}>{step}</li>)}
            </ol>
            {!!missingSearched.length && <Button variant="outline" size="sm" className="h-auto max-w-full whitespace-normal gap-2"
                onClick={() => save({ shopping: addGroceries(data.shopping, missingSearched) }, () =>
                    setMessage('Added to shopping · ' + missingSearched.join(', ')))}>
                <ShoppingBasket className="shrink-0" size={16} />Add {missingSearched.join(', ')} to shopping
            </Button>}
        </article>}
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {message && <p role="status" className="mb-3 text-sm font-medium text-emerald-800">{message}</p>}
        {!results.length && !onlineSearch.result && <div className="rounded-2xl border bg-card p-6 flex flex-wrap items-center justify-between gap-3">
            <p>No built-in matches. {trimmedSearch ? 'Search with AI for this recipe, or ' : 'Try another ingredient, clear a filter or '}<Link to="/fridge" className="underline">update your fridge</Link>.</p>
            {trimmedSearch && <Button size="sm" disabled={onlineSearch.pending} onClick={findAnyRecipe}>
                {onlineSearch.pending ? 'Searching…' : `Find "${trimmedSearch}"`}
            </Button>}
        </div>}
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
