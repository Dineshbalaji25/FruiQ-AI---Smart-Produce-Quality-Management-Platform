import { useState } from 'react'
import { Bell, CalendarPlus } from 'lucide-react'
import { Button } from '../common/Button'
import type { FridgeItem } from '../../utils/fridge'
import { calendarFor, reminderKey, reminderTime } from '../../utils/reminders'

export function Reminders({ items }: { items: FridgeItem[] }) {
    const [enabledTime, setEnabledTime] = useState(reminderTime)
    const [time, setTime] = useState(enabledTime || '09:00')
    const [message, setMessage] = useState('')

    async function configure(enable: boolean) {
        try {
            if (enable) {
                if (!('Notification' in window) || await Notification.requestPermission() !== 'granted') {
                    setMessage('Browser alerts are unavailable. You can still export calendar reminders.')
                    return
                }
                localStorage.setItem(reminderKey, time)
            } else localStorage.removeItem(reminderKey)
            setEnabledTime(enable ? time : '')
            setMessage(enable ? 'Daily reminder saved.' : 'Browser reminders off.')
            window.dispatchEvent(new Event('fruiq-reminders'))
        } catch { setMessage('Unable to save alerts. Check browser permissions.') }
    }

    function download() {
        const file = calendarFor(items, time)
        if (!file) {
            setMessage('Add an item with a future check date and time first.')
            return
        }
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([file], { type: 'text/calendar;charset=utf-8' }))
        link.download = 'fruiq-checks.ics'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 1000)
        setMessage('Import the file into your calendar. Later edits will not sync.')
    }

    return <details className="rounded-2xl bg-card border px-4 py-3 mt-4">
        <summary className="cursor-pointer text-sm font-bold">
            <Bell size={16} className="inline mx-2" />Daily reminders · {enabledTime || 'Off'}
        </summary>
        <p className="text-sm text-muted-foreground my-3">One alert for items due today or overdue while FruiQ is open. Export upcoming checks to your calendar for reminders when closed.</p>
        <div className="flex gap-2 flex-wrap items-center">
            <input aria-label="Reminder time" type="time" value={time} className="border rounded-lg p-2 text-sm" onChange={e => setTime(e.target.value)} />
            {(!enabledTime || enabledTime !== time) && <Button size="sm" disabled={!time} onClick={() => configure(true)}>{enabledTime ? 'Save time' : 'Enable alerts'}</Button>}
            {enabledTime && <Button variant="outline" size="sm" onClick={() => configure(false)}>Turn off</Button>}
            <Button variant="outline" size="sm" disabled={!time} onClick={download}><CalendarPlus size={15} className="mr-2" />Export calendar</Button>
        </div>
        {message && <p className="text-sm mt-2" role="status">{message}</p>}
    </details>
}
