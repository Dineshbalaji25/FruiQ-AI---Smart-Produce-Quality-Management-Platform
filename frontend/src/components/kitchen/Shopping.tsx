import { useState } from 'react'
import { Check, Minus, Plus, Trash2 } from 'lucide-react'
import { Button } from '../common/Button'
import { addGroceries, buyItem, inStock } from '../../utils/shopping'
import { useKitchen } from './useKitchen'

export function Shopping() {
    const { data, save } = useKitchen()
    const [name, setName] = useState('')
    const [count, setCount] = useState('1')
    const [message, setMessage] = useState('')
    if (!data) return null
    const { items, shopping } = data
    const existing = inStock(items, name)
    const duplicate = inStock(shopping, name)

    return <section className="space-y-4">
        <h2 className="text-2xl font-bold">Shopping list</h2>
        <p className="text-sm text-muted-foreground">Mark a purchase as bought to move it into your fridge. Set a check date there when you unpack.</p>
        <form className="bg-card p-4 rounded-2xl border flex flex-wrap items-end gap-3" onSubmit={event => {
            event.preventDefault()
            const next = addGroceries(shopping, [name], Number(count))
            if (next.length === shopping.length) return
            save({ shopping: next }, () => { setMessage(''); setName(''); setCount('1') })
        }}>
            <label className="text-sm font-semibold flex-1 min-w-36">Shopping item
                <input className="block border rounded-xl p-2.5 w-full font-normal mt-1" value={name} maxLength={60} required
                    placeholder="e.g. Tomatoes" onChange={e => setName(e.target.value)} />
            </label>
            <label className="text-sm font-semibold">Quantity
                <input className="block border rounded-xl p-2.5 w-20 font-normal mt-1" type="number" value={count} min={1} step={1}
                    required onChange={e => setCount(e.target.value)} />
            </label>
            <Button type="submit" className="bg-emerald-700 text-white hover:bg-emerald-800" disabled={!!duplicate || !name.trim()}>Add to list</Button>
            {!!(existing || duplicate) && <p className="w-full text-sm text-amber-800" role="status">
                {existing > 0 && existing + ' already in the fridge. '}
                {duplicate > 0 && 'Already on the list. Adjust its quantity below.'}
            </p>}
        </form>
        {message && <p role="status" className="text-emerald-800 text-sm">{message}</p>}
        {!shopping.length && <p className="text-sm text-muted-foreground">Your list is empty. Add items here or from a recipe.</p>}
        <ul className="space-y-3">
            {shopping.map(row => {
                const stock = inStock(items, row.name)
                const adjust = (change: number) => save({ shopping: shopping.map(item =>
                    item.id === row.id ? { ...item, quantity: row.quantity + change } : item) })
                return <li key={row.id} className="bg-card border rounded-2xl p-4 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-32">
                        <h3 className="font-semibold break-all">{row.name}</h3>
                        {stock > 0 && <p className="text-sm text-amber-800">{stock} in fridge</p>}
                    </div>
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="icon" aria-label={'Decrease ' + row.name} disabled={row.quantity <= 1} onClick={() => adjust(-1)}><Minus size={14} /></Button>
                        <span>{row.quantity}</span>
                        <Button variant="outline" size="icon" aria-label={'Increase ' + row.name} disabled={row.quantity >= Number.MAX_SAFE_INTEGER} onClick={() => adjust(1)}><Plus size={14} /></Button>
                    </div>
                    <Button className="gap-1" variant="outline" aria-label={'Bought ' + row.name}
                        onClick={() => save(buyItem(data, row.id), () => setMessage(row.name + ' moved to the fridge.'))}><Check size={16} />Bought</Button>
                    <Button variant="ghost" size="icon" aria-label={'Remove ' + row.name}
                        onClick={() => save({ shopping: shopping.filter(item => item.id !== row.id) })}><Trash2 size={16} /></Button>
                </li>
            })}
        </ul>
    </section>
}
