import { useState } from 'react'
import { Button } from '../common/Button'
import { validItem } from '../../utils/fridge'
import { newId } from '../../utils/shopping'
import { useKitchen } from './useKitchen'
import { useKitchenRequest } from './useKitchenRequest'

interface ReceiptRow {
    name: string
    quantity: number
    price: string
    measure: string
    excluded?: boolean
}

export function ReceiptImport() {
    const { data, save } = useKitchen()
    const { pending, error, result, submit, setResult, setError } = useKitchenRequest<{ items: ReceiptRow[] }>()
    const [message, setMessage] = useState('')
    const rows = result?.items ?? []
    const selected = rows.filter(row => !row.excluded)
    const valid = selected.length > 0 && selected.every(row => validItem({ ...row, id: 'review', checkOn: '' }))

    function read(file: File) {
        setMessage('')
        if (file.size > 8 * 1024 * 1024) {
            setError('Choose a receipt up to 8 MB.')
            return
        }
        const body = new FormData()
        body.append('image', file, 'receipt')
        void submit('receipt', body, 95000)
    }

    function update(index: number, change: Partial<ReceiptRow>) {
        setResult({ items: rows.map((row, i) => i === index ? { ...row, ...change } : row) })
    }

    function confirm() {
        if (!data || !valid) return
        const items = selected.map(row => ({
            id: newId(), name: row.name.trim(), quantity: row.quantity, checkOn: '',
        }))
        save({ items: [...data.items, ...items] }, () => {
            setMessage(`Added ${items.length} ${items.length === 1 ? 'entry' : 'entries'} to your fridge.`)
            setResult(null)
        })
    }

    return <div className="space-y-3 text-sm">
        {!rows.length ? <>
            <p>Use an upright photo of the item list in English. PaddleOCR reads it on the FruiQ server. Review the results before saving.</p>
            <label className="block font-semibold">Receipt photo
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={pending}
                    className="block w-full text-xs mt-2 file:rounded-lg file:border-0 file:bg-emerald-800 file:text-white file:mr-2 file:py-2.5 file:px-3 file:font-semibold file:cursor-pointer"
                    onChange={e => {
                        const file = e.target.files?.[0]
                        e.target.value = ''
                        if (file) read(file)
                    }} />
            </label>
            <p className="text-xs text-muted-foreground">JPG, PNG or WebP · Up to 8 MB</p>
            {pending && <p role="status">Reading receipt with PaddleOCR…</p>}
            {error && <p role="alert" className="text-red-700">{error}</p>}
            {message && <p role="status" className="text-emerald-800 font-medium">{message}</p>}
        </> : <>
            <h3 className="font-bold text-base">Review your receipt</h3>
            <p>Check each name and quantity. Weights count as one pack by default. Only selected names and quantities will be saved on this device.</p>
            <div className="grid grid-cols-[1.25rem_minmax(0,1fr)_4.5rem] gap-x-2 gap-y-3 items-start">
                <span /><span className="font-semibold">Item</span><span className="font-semibold">Qty</span>
                {rows.map((row, i) => <div key={i} className="contents">
                    <input type="checkbox" aria-label={`Include row ${i + 1}`} checked={!row.excluded}
                        className="mt-2.5 size-4 accent-emerald-700" onChange={e => update(i, { excluded: !e.target.checked })} />
                    <div className="min-w-0">
                        <input aria-label={`Name for row ${i + 1}`} maxLength={60} disabled={row.excluded} value={row.name}
                            className="w-full rounded-lg border bg-background p-2 disabled:opacity-50" onChange={e => update(i, { name: e.target.value })} />
                        <p className="mt-1 text-xs text-muted-foreground">{row.measure && row.measure + ' · '}Amount {row.price}</p>
                    </div>
                    <input aria-label={`Quantity for row ${i + 1}`} type="number" min="1" step="1" disabled={row.excluded}
                        className="w-full rounded-lg border bg-background p-2 disabled:opacity-50" value={row.quantity || ''}
                        onChange={e => update(i, { quantity: Number(e.target.value) })} />
                </div>)}
            </div>
            {!valid && <p role="status">Select at least one item and enter a name and positive whole quantity for each.</p>}
            <div className="flex gap-2 flex-wrap">
                <Button disabled={!valid} onClick={confirm}>Add to fridge</Button>
                <Button variant="outline" onClick={() => setResult(null)}>Discard</Button>
            </div>
        </>}
    </div>
}
