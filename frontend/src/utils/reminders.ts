import { localDate, type FridgeItem } from './fridge'

export const reminderKey = 'fruiq.reminders.time'
const validTime = /^([01]\d|2[0-3]):[0-5]\d$/

export function reminderTime() {
    try {
        const value = localStorage.getItem(reminderKey) ?? ''
        return validTime.test(value) ? value : ''
    } catch { return '' }
}

async function notify(body: string) {
    if (!('Notification' in window) || Notification.permission !== 'granted') throw new Error()
    const title = 'Time to check your produce'
    const options = { body, tag: 'fruiq-check' }
    if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.register('/reminders.js')
        const worker = await navigator.serviceWorker.ready
        await worker.showNotification(title, options)
    } else {
        const alert = new Notification(title, options)
        alert.onclick = () => { window.focus(); window.location.hash = '/fridge' }
    }
}

export async function deliverReminder(items: FridgeItem[], scope: string, now: Date, send = notify) {
    const time = reminderTime()
    const today = localDate(now)
    if (!time || now.toTimeString().slice(0, 5) < time) return
    const due = items.filter(item => item.checkOn && item.checkOn <= today)
    if (!due.length) return
    const key = 'fruiq.lastReminder.' + scope
    try {
        if (localStorage.getItem(key) === today) return
        localStorage.setItem(key, today)
        const names = due.slice(0, 3).map(item => item.name).join(', ')
        await send(names + (due.length > 3 ? ' and ' + (due.length - 3) + ' more' : ''))
        return true
    } catch {
        try { localStorage.removeItem(key) } catch { /* Storage disabled */ }
        return false
    }
}

function calendarText(text: string) {
    return text.replace(/([\\,;])/g, '\\$1').replace(/\r\n?|\n/g, '\\n')
}

// Floating times keep checks at the selected local hour in calendar apps.
export function calendarFor(items: FridgeItem[], time: string, now = new Date()) {
    if (!validTime.test(time)) return ''
    const start = localDate(now) + 'T' + now.toTimeString().slice(0, 5)
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FruiQ//Kitchen//EN']
    for (const item of items) {
        if (!item.checkOn || item.checkOn + 'T' + time <= start) continue
        const label = 'Check ' + calendarText(item.name)
        lines.push('BEGIN:VEVENT', 'UID:' + calendarText(item.id) + '@fruiq',
            'DTSTAMP:' + now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
            'DTSTART:' + item.checkOn.replaceAll('-', '') + 'T' + time.replace(':', '') + '00',
            'DURATION:PT10M', 'SUMMARY:' + label, 'BEGIN:VALARM', 'ACTION:DISPLAY',
            'DESCRIPTION:' + label, 'TRIGGER:PT0S', 'END:VALARM', 'END:VEVENT')
    }
    if (lines.length === 3) return ''
    return [...lines, 'END:VCALENDAR', ''].join('\r\n')
}
