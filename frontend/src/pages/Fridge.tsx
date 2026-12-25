import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { CalendarDays, Camera, Leaf, Pencil, Refrigerator, Plus, Trash2, ShoppingBasket, PiggyBank } from 'lucide-react'
import { Button } from '../components/common/Button'
import { checkLabel, validItem, type FridgeItem } from '../utils/fridge'
import { newId } from '../utils/shopping'
import { KitchenTools } from '../components/kitchen/KitchenTools'
import { Reminders } from '../components/kitchen/Reminders'
import { Shopping } from '../components/kitchen/Shopping'
import { Savings, LogItem } from '../components/kitchen/Savings'
import { useKitchen } from '../components/kitchen/useKitchen'

const sections = [
    { name: 'Fridge', Icon: Refrigerator },
    { name: 'Shopping', Icon: ShoppingBasket },
    { name: 'Savings', Icon: PiggyBank },
] as const

const emptyDraft = { id: '', name: '', quantity: '1', checkOn: '' }
const field = 'mt-1.5 block w-full min-w-0 rounded-xl border bg-background px-3 py-2.5 text-base font-normal focus:outline-2 focus:outline-emerald-600'

export function Fridge() {
    const { data, error, setError } = useKitchen()
    const [params, setParams] = useSearchParams()
    const section = sections.find(entry => entry.name.toLowerCase() === params.get('view'))?.name ?? 'Fridge'

    return <div className="wrap content-page kitchen-page">
        <div className="page-heading">
            <div>
                <h1>My Fridge</h1>
                <p>Track your produce, plan purchases and log what you use. Saved on this device.</p>
            </div>
            <Link to="/scan" className="action secondary-action"><Camera size={18} />Scan produce</Link>
        </div>
        <div className="kitchen-views" role="group" aria-label="Kitchen views">
            {sections.map(({ name, Icon }) => (
                <button key={name} type="button" aria-pressed={section === name}
                    onClick={() => {
                        setError('')
                        setParams(name === 'Fridge' ? {} : { view: name.toLowerCase() })
                    }}>
                    <Icon size={18} />{name}
                </button>
            ))}
        </div>
        {error && <p role="alert" className="text-sm text-red-700 mb-3">{error}</p>}
        {!data ? <p role="alert">Could not load your fridge. Check browser storage and reload. Your data is unchanged.</p>
            : section === 'Shopping' ? <Shopping />
            : section === 'Savings' ? <Savings />
            : <Inventory items={data.items} />}
    </div>
}

function Inventory({ items }: { items: FridgeItem[] }) {
    const { state } = useLocation()
    const navigate = useNavigate()
    const { save: persist, setError, today } = useKitchen()
    const [logId, setLogId] = useState('')

    const [draft, setDraft] = useState(() => ({
        ...emptyDraft,
        name: String(state?.fromScan?.name ?? ''),
        checkOn: String(state?.fromScan?.checkOn ?? ''),
    }))
    const [removed, setRemoved] = useState<FridgeItem | null>(null)
    const editing = useRef<FridgeItem | null>(null)
    const nameInput = useRef<HTMLInputElement>(null)
    const form = useRef<HTMLFormElement>(null)

    useEffect(() => {
        if (state?.fromScan) form.current?.scrollIntoView?.({ block: 'center' })
    }, [state])

    function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const item = {
            id: draft.id || newId(),
            name: draft.name.trim(),
            quantity: Number(draft.quantity),
            checkOn: draft.checkOn,
        }
        if (!validItem(item)) {
            setError('Enter a produce name, a positive whole quantity and a valid date or leave the date blank.')
            return
        }
        if (draft.id) {
            const current = items.find(entry => entry.id === draft.id)
            const original = editing.current
            if (!current || !original || current.quantity !== original.quantity ||
                current.name !== original.name || current.checkOn !== original.checkOn) {
                setError('This item changed while you were editing. Cancel and reopen it to see the latest quantity.')
                return
            }
        }
        const next = draft.id ? items.map(entry => entry.id === draft.id ? item : entry) : [...items, item]
        persist({ items: next }, () => {
            setDraft(emptyDraft)
            setRemoved(null)
            if (state?.fromScan) navigate('/fridge', { replace: true, state: null })
        })
    }

    const sorted = [...items].sort((a, b) => (a.checkOn || 'z').localeCompare(b.checkOn || 'z'))
    const due = items.filter(item => item.checkOn && item.checkOn <= today).length

    return (
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_19rem] items-start">
            <section className="min-w-0">
                <div className="rounded-2xl bg-primary text-white p-5 flex items-center gap-4 mb-4">
                    <Refrigerator className="shrink-0 text-emerald-100" size={32} />
                    <div aria-live="polite">
                        <h2 className="text-xl font-bold">{due ? `${due} to check today` : 'Nothing due today'}</h2>
                        <p className="text-emerald-100 text-sm">{items.length} {items.length === 1 ? 'entry' : 'entries'} · Earliest checks first</p>
                    </div>
                </div>
                <KitchenTools />
                {removed && !items.some(item => item.id === removed.id) && (
                    <div role="status" className="flex items-center justify-between gap-2 px-3 py-2 mb-3 bg-muted rounded-lg">
                        <span className="truncate">{removed.name} removed</span>
                        <Button size="sm" variant="outline" onClick={() => persist({ items: [...items, removed] }, () => setRemoved(null))}>Undo</Button>
                    </div>
                )}
                {!items.length ? (
                    <div className="rounded-2xl border border-dashed px-5 py-9 text-center">
                        <Leaf className="mx-auto text-emerald-600 mb-3" size={28} />
                        <h3 className="font-bold">What did you bring home?</h3>
                        <p className="mt-1 text-sm text-muted-foreground">Add produce by hand or start with a scan.</p>
                    </div>
                ) : (
                    <ul className="space-y-3">
                        {sorted.map(item => (
                            <li key={item.id} className="flex flex-wrap items-center gap-2 p-4 rounded-2xl border bg-card shadow-sm">
                                <div className="min-w-0 flex-1">
                                    <h3 className="font-bold break-words">{item.name}</h3>
                                    <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm mt-1 text-muted-foreground">
                                        <span>Qty {item.quantity}</span>
                                        <span className={`inline-flex items-center gap-1 ${item.checkOn && item.checkOn <= today ? 'text-amber-700 font-semibold' : ''}`}>
                                            <CalendarDays size={14} />{checkLabel(item.checkOn, today)}
                                        </span>
                                    </div>
                                </div>
                                <Button size="sm" variant="outline" aria-label={`Log ${item.name}`}
                                    onClick={() => setLogId(logId === item.id ? '' : item.id)}>Log</Button>
                                <Button size="icon" variant="ghost" aria-label={`Edit ${item.name}`} onClick={() => {
                                    editing.current = item
                                    setDraft({ ...item, quantity: String(item.quantity) })
                                    setError('')
                                    nameInput.current?.focus()
                                }}><Pencil size={17} /></Button>
                                <Button size="icon" variant="ghost" aria-label={`Remove ${item.name}`} onClick={() => {
                                    persist({ items: items.filter(entry => entry.id !== item.id) }, () => {
                                        setRemoved(item)
                                        if (draft.id === item.id) setDraft(emptyDraft)
                                    })
                                }}><Trash2 size={17} /></Button>
                                {logId === item.id && <LogItem item={item} close={() => setLogId('')} />}
                            </li>
                        ))}
                    </ul>
                )}
                <Reminders items={items} />
            </section>
            <form ref={form} onSubmit={save} className="rounded-2xl border bg-card shadow-sm p-5 space-y-4 md:sticky md:top-24">
                <h2 className="text-xl font-bold">{draft.id ? 'Edit produce' : 'Add produce'}</h2>
                <label className="block text-sm font-semibold">Produce name
                    <input ref={nameInput} className={field} required maxLength={60} placeholder="e.g. Banana" value={draft.name}
                        onChange={e => setDraft({ ...draft, name: e.target.value })} />
                </label>
                <label className="block text-sm font-semibold">Quantity
                    <input className={field} type="number" min={1} step={1} required value={draft.quantity}
                        onChange={e => setDraft({ ...draft, quantity: e.target.value })} />
                </label>
                <label className="block text-sm font-semibold">Check on
                    <input className={field} type="date" value={draft.checkOn} aria-describedby="date-help"
                        onChange={e => setDraft({ ...draft, checkOn: e.target.value })} />
                </label>
                <p id="date-help" className="text-xs text-muted-foreground leading-relaxed">
                    Optional check date. Set up daily alerts or calendar reminders below the list. A check date cannot guarantee freshness or safety.
                </p>
                <Button type="submit" className="w-full rounded-xl bg-primary text-white gap-1">
                    {!draft.id && <Plus size={18} />}{draft.id ? 'Save changes' : 'Save item'}
                </Button>
                {draft.id && (
                    <Button type="button" variant="outline" className="w-full" onClick={() => {
                        setDraft(emptyDraft)
                        setError('')
                    }}>Cancel</Button>
                )}
            </form>
        </div>
    )
}
