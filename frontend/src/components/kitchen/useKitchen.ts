import { createContext, useContext, useEffect, useState } from 'react'
import { fridgeKey, localDate } from '../../utils/fridge'
import { deliverReminder } from '../../utils/reminders'
import { loadKitchen, saveLocal, type Kitchen } from '../../utils/kitchen'

export function useKitchenState() {
    const [data, setData] = useState(loadKitchen)
    const [today, setToday] = useState(() => localDate())
    const [error, setError] = useState('')

    useEffect(() => {
        const onStorage = (event: StorageEvent) => {
            if (event.key === fridgeKey || event.key === null) setData(loadKitchen())
        }
        window.addEventListener('storage', onStorage)
        return () => window.removeEventListener('storage', onStorage)
    }, [])

    useEffect(() => {
        const tick = () => {
            const now = new Date()
            setToday(localDate(now))
            if (data) void deliverReminder(data.items, 'local', now)
        }
        const first = window.setTimeout(tick, 0)
        const timer = window.setInterval(tick, 60000)
        window.addEventListener('fruiq-reminders', tick)
        document.addEventListener('visibilitychange', tick)
        return () => {
            clearTimeout(first)
            clearInterval(timer)
            window.removeEventListener('fruiq-reminders', tick)
            document.removeEventListener('visibilitychange', tick)
        }
    }, [data])

    function save(patch: Partial<Kitchen>, done?: () => void) {
        if (!data) return
        const next = { ...data, ...patch }
        try {
            saveLocal(next)
            setData(next)
            setError('')
            done?.()
        } catch {
            setError('Could not save changes. Check browser storage permissions and try again.')
        }
    }

    return { data, today, save, error, setError }
}

export const KitchenContext = createContext<ReturnType<typeof useKitchenState> | null>(null)
export function useKitchen() {
    const state = useContext(KitchenContext)
    if (!state) throw new Error('Missing KitchenProvider')
    return state
}
