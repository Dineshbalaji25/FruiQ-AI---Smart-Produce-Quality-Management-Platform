import { useState } from 'react'
import { Apple, ReceiptText } from 'lucide-react'
import { Button } from '../common/Button'
import { ReceiptImport } from './ReceiptImport'
import { useKitchenRequest } from './useKitchenRequest'

const tools = [
    { label: 'Scan receipt', Icon: ReceiptText },
    { label: 'Nutrition', Icon: Apple },
] as const

export function KitchenTools() {
    const [active, setActive] = useState('')
    return <div className="rounded-2xl border bg-card mb-4">
        <div role="group" aria-label="Kitchen tools" className="grid grid-cols-2 gap-1 p-1.5">
            {tools.map(({ label, Icon }) =>
                <button type="button" key={label} aria-expanded={active === label}
                    className="flex items-center justify-center flex-col sm:flex-row text-xs sm:text-sm gap-1.5 py-2.5 rounded-xl font-semibold text-emerald-900 hover:bg-emerald-50 aria-expanded:bg-emerald-100"
                    onClick={() => setActive(active === label ? '' : label)}>
                    <Icon size={17} />{label}
                </button>)}
        </div>
        <div hidden={active !== 'Scan receipt'} className="border-t p-4"><ReceiptImport /></div>
        {active === 'Nutrition' && <Lookup />}
    </div>
}

interface Food {
    fdcId: number
    description: string
    kcal: number | null
    fat: number | null
    protein: number | null
    carbs: number | null
}


const field = 'mt-1 block w-full rounded-lg border bg-background p-2 text-base font-normal'

function Lookup() {
    const [value, setValue] = useState('')
    const { submit, pending, error, setError, result, setResult } = useKitchenRequest<{ foods: Food[] }>()
    return <div className="border-t p-4 space-y-3 text-sm">
        <form onSubmit={e => {
            e.preventDefault()
            if (value.trim()) void submit('nutrition', { food: value.trim() })
        }}>
            <p className="text-muted-foreground mb-3">Look up nutrients per 100 g. Only the food name goes to USDA FoodData Central.</p>
            <div className="flex flex-wrap gap-2 items-end">
                <label className="font-semibold flex-1 min-w-32">Food name
                    <input className={field} maxLength={60} placeholder="e.g. Banana"
                        value={value} disabled={pending} required onChange={e => {
                            setValue(e.target.value)
                            setResult(null)
                            setError('')
                        }} />
                </label>
                <Button type="submit" disabled={pending || !value.trim()}>{pending ? 'Looking up…' : 'Find food'}</Button>
            </div>
        </form>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {result && <Nutrition foods={result.foods} />}
    </div>
}

function Nutrition({ foods }: { foods: Food[] }) {
    const [id, setId] = useState(foods[0].fdcId)
    const choice = foods.find(item => item.fdcId === id) ?? foods[0]
    return <div className="space-y-3">
        <label className="block font-semibold">USDA match
            <select className={field} value={choice.fdcId} onChange={e => setId(Number(e.target.value))}>
                {foods.map(item => <option value={item.fdcId} key={item.fdcId}>{item.description}</option>)}
            </select>
        </label>
        <dl aria-live="polite" className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-emerald-950">
            {([['Energy', choice.kcal, 'kcal'], ['Protein', choice.protein, 'g'],
                ['Carbs', choice.carbs, 'g'], ['Fat', choice.fat, 'g']] as const).map(([name, value, unit]) =>
                <div className="rounded-xl bg-emerald-50 p-2" key={name}>
                    <dt className="text-xs">{name}</dt><dd className="font-bold">{value == null ? '—' : value + ' ' + unit}</dd>
                </div>)}
        </dl>
        <a className="underline text-xs" target="_blank" rel="noreferrer" href={`https://fdc.nal.usda.gov/food-details/${choice.fdcId}/nutrients`}>USDA FoodData Central · per 100 g</a>
    </div>
}
