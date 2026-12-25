// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { deliverReminder, calendarFor, reminderKey } from '../src/utils/reminders'

const banana = { id: 'b', name: 'Banana', quantity: 2, checkOn: '2026-12-20' }
const items = [banana, { ...banana, id: 'a', name: 'Apple', checkOn: '2026-12-21' },
    { ...banana, id: 'c', name: 'Corn', checkOn: '' }]
afterEach(() => { localStorage.clear(); vi.unstubAllGlobals() })

it('sends one local-time summary daily, including overdue items but skipping future and undated entries', async () => {
    const send = vi.fn()
    localStorage.setItem(reminderKey, '09:30')
    const run = (day: number, minute: number) =>
        deliverReminder(items, 'local', new Date(2026, 11, day, 9, minute), send)
    await run(19, 35)
    await run(20, 29)
    expect(send).not.toHaveBeenCalled()
    await run(20, 30)
    await run(20, 59)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith('Banana')
    await run(21, 30)
    expect(send).toHaveBeenLastCalledWith('Banana, Apple')
})

it('requires opt-in, handles a failed delivery and allows retry', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(undefined)
    const run = () => deliverReminder(items, 'local', new Date(2026, 11, 20, 10), send)
    await run()
    expect(send).not.toHaveBeenCalled()
    localStorage.setItem(reminderKey, '09:00')
    expect(await run()).toBe(false)
    await run()
    expect(send).toHaveBeenCalledTimes(2)
})

it('exports future calendar alarms in local time with stable IDs and escaped names', () => {
    const file = calendarFor([{...banana, name: 'Lime, pear; test\nEND:VEVENT'}, ...items.slice(1)], '08:45', new Date(2026,11,20,7))
    expect(file).toContain('DTSTART:20261220T084500')
    expect(file).toContain('UID:b@fruiq')
    expect(file).toContain('Lime\\, pear\\; test\\nEND:VEVENT')
    expect(file.match(/BEGIN:VALARM/g)).toHaveLength(2)
    expect(calendarFor(items, '08:45', new Date(2026,11,20,9))).not.toContain('UID:b@fruiq')
})
