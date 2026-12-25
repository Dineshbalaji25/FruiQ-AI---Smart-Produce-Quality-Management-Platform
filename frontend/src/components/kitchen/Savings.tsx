import { useState } from 'react'
import { Button } from '../common/Button'
import type { FridgeItem } from '../../utils/fridge'
import { logOutcome, money, totals, undoOutcome, valueInPaise, type Outcome } from '../../utils/savings'
import { useKitchen } from './useKitchen'

const outcomes = { used: 'Used', saved: 'Saved from waste', discarded: 'Discarded' }

export function LogItem({ item, close }: { item: FridgeItem, close: () => void }) {
    const { data, today, save, setError } = useKitchen()
    const [kind, setKind] = useState<Outcome['kind']>('used')
    const [quantity, setQuantity] = useState('1')
    const [value, setValue] = useState('')
    if (!data) return null
    return <form className="flex flex-wrap gap-2 w-full border-t pt-3 mt-2 text-sm items-end" onSubmit={event => {
        event.preventDefault()
        const paise = kind === 'saved' ? valueInPaise(value) : 0
        if (paise === null) return setError('Enter the total value for this quantity in rupees, with up to two decimal places.')
        const next = logOutcome(data, item.id, kind, Number(quantity), paise, today)
        if (next === data) return setError('Check the remaining quantity.')
        save(next, close)
    }}>
        <label>Outcome
            <select value={kind} onChange={e => setKind(e.target.value as Outcome['kind'])} className="block mt-1 border rounded-lg p-2">
                {Object.entries(outcomes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
        </label>
        <label>Quantity used
            <input className="block mt-1 w-24 border rounded-lg p-2" type="number" min={1} max={item.quantity}
                required value={quantity} onChange={e => setQuantity(e.target.value)} />
        </label>
        {kind === 'saved' && <label>Value saved (₹)
            <input className="block mt-1 w-32 border rounded-lg p-2" type="number" min={0} step=".01" max={9999999.99} placeholder="Total" required
                value={value} onChange={e => setValue(e.target.value)} />
        </label>}
        <Button size="sm" type="submit">Record</Button>
        <Button size="sm" variant="outline" type="button" onClick={close}>Cancel</Button>
        {kind === 'saved' && <p className="text-xs text-muted-foreground">Enter the total estimated value of the produce you used that would otherwise have been thrown away.</p>}
    </form>
}

export function Savings() {
    const { data, today, save, setError } = useKitchen()
    const [monthly, setMonthly] = useState(true)
    if (!data) return null
    const month = monthly ? today.slice(0, 7) : ''
    const stats = totals(data.history, month)
    const history = data.history.filter(entry => entry.date.startsWith(month))
    return <section className="space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="text-2xl font-bold">Savings</h2>
            <select className="rounded-lg bg-card border px-3 py-2" aria-label="Period" value={monthly ? 'month' : 'all'} onChange={e => setMonthly(e.target.value === 'month')}>
                <option value="month">This month</option><option value="all">All time</option>
            </select>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {Object.entries({ 'Estimated savings': money(stats.paise), 'Used in total': stats.used, 'Saved from waste': stats.saved, Discarded: stats.discarded })
                .map(([title, value]) => <div key={title} className="rounded-xl border bg-card p-4 first:bg-emerald-950 first:text-white">
                    <div className="text-xs">{title}</div><div className="text-xl font-bold mt-2 break-all">{value}</div>
                </div>)}
        </div>
        <p className="text-sm text-muted-foreground">Use Log beside a fridge item to record what happened. Estimated savings only include amounts you enter for items saved from waste.</p>
        {history.length === 0 ? <p>No entries for this period.</p> : <>
            {history[0] === data.history[0] && <Button variant="outline" onClick={() => {
                const next = undoOutcome(data)
                if (next === data) setError('This batch has been edited. Its earlier quantity cannot be restored automatically.')
                else save(next)
            }}>Undo last entry</Button>}
            <ul className="divide-y rounded-xl bg-card border">
                {history.map((entry, i) => <li key={i} className="p-4 flex flex-wrap gap-2 items-center">
                    <span className="text-sm text-muted-foreground">{entry.date}</span>
                    <strong className="flex-1 break-all">{entry.name} × {entry.quantity}</strong>
                    <span className="text-sm">{outcomes[entry.kind]}</span>
                    {entry.kind === 'saved' && <span className="font-semibold text-emerald-800">{money(entry.paise)}</span>}
                </li>)}
            </ul>
        </>}
    </section>
}
