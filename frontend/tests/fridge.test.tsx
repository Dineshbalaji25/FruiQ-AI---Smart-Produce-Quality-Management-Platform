// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Fridge } from '../src/pages/Fridge'
import { KitchenProvider } from '../src/components/kitchen/KitchenProvider'
import { checkDate, fridgeKey } from '../src/utils/fridge'

function openFridge() {
    return render(<MemoryRouter><KitchenProvider><Fridge /></KitchenProvider></MemoryRouter>)
}

function addItem(name: string, quantity = '1', date = '') {
    fireEvent.change(screen.getByLabelText('Produce name'), { target: { value: name } })
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: quantity } })
    fireEvent.change(screen.getByLabelText('Check on'), { target: { value: date } })
    fireEvent.click(screen.getByRole('button', { name: 'Save item' }))
}

afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    vi.useRealTimers()
    localStorage.clear()
})

describe('My Fridge', () => {
    it('adds, edits and removes an item and persists changes across visits', () => {
        const page = openFridge()
        addItem(' Banana ', '4')
        fireEvent.click(screen.getByRole('button', { name: 'Edit Banana' }))
        fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } })
        fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
        page.unmount()
        openFridge()
        expect(screen.getAllByText('Banana')).toHaveLength(1)
        expect(screen.getByText('Qty 2')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Remove Banana' }))
        expect(screen.queryByText('Banana')).toBeNull()
        expect(JSON.parse(localStorage.getItem(fridgeKey)!)).toEqual([])
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
        expect(screen.getByText('Banana')).toBeTruthy()
    })

    it('shows earlier checks first and leaves undated items at the end', () => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date(2026, 11, 31, 0, 5))
        openFridge()
        addItem('Mango')
        addItem('Apple', '1', '2027-01-01')
        addItem('Tomato', '2', '2026-12-31')
        expect(screen.getAllByRole('listitem').map(row => row.querySelector('h3')?.textContent))
            .toEqual(['Tomato', 'Apple', 'Mango'])
        expect(screen.getByText('Check today')).toBeTruthy()
        expect(screen.getByText('Tomorrow')).toBeTruthy()
        expect(screen.getByText('No date set')).toBeTruthy()
    })

    it('uses the local calendar and schedules a check one day before the estimate', () => {
        const date = new Date(2026, 11, 31, 0, 5)
        expect(checkDate(1, date)).toBe('2026-12-31')
        expect(checkDate(3, date)).toBe('2027-01-02')
    })

    it('keeps separate purchases of the same produce and rejects blank names and invalid counts', () => {
        openFridge()
        addItem('    ')
        addItem('Apple', '0')
        addItem('Apple', '1.5')
        expect(screen.queryAllByRole('listitem')).toHaveLength(0)
        addItem('Apple', '3')
        addItem('Apple')
        expect(screen.getAllByRole('listitem')).toHaveLength(2)
    })

    it('leaves unreadable data intact', () => {
        localStorage.setItem(fridgeKey, '[{"name":false}]')
        openFridge()
        expect(screen.getByRole('alert').textContent).toMatch(/could not load/i)
        expect(localStorage.getItem(fridgeKey)).toBe('[{"name":false}]')
    })

    it('does not show a successful save when browser storage is full', () => {
        openFridge()
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded') })
        addItem('Mango')
        expect(screen.getByRole('alert').textContent).toMatch(/could not save/i)
        expect(screen.queryByRole('listitem')).toBeNull()
        expect(screen.getByDisplayValue('Mango')).toBeTruthy()
    })
})
