// @vitest-environment jsdom
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { Recipes } from '../src/components/kitchen/Recipes'
import { Fridge } from '../src/pages/Fridge'
import { KitchenProvider } from '../src/components/kitchen/KitchenProvider'
import { fridgeKey, localDate } from '../src/utils/fridge'

const items = [{ id: 'a', name: 'Banana', quantity: 3, checkOn: localDate() }]
const open = () => render(<MemoryRouter><KitchenProvider><Routes>
        <Route path="/" element={<><Link to="/recipes">Recipes</Link><Fridge /></>} />
        <Route path="/fridge" element={<Fridge />} />
        <Route path="/recipes" element={<Recipes />} />
    </Routes></KitchenProvider></MemoryRouter>)
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const field = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), {target: {value}})

afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    localStorage.clear()
    sessionStorage.clear()
})

it('uses a legacy fridge, saves favourites and turns missing ingredients into purchases', () => {
    localStorage.setItem(fridgeKey, JSON.stringify(items))
    const page = open()
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    expect(screen.getByText('Banana shake')).toBeTruthy()
    click('Favourite Banana shake')
    click('Add missing for Banana shake')
    fireEvent.click(screen.getByRole('link', { name: 'Shopping list' }))
    expect(screen.getByText('Milk')).toBeTruthy()
    field('Shopping item', 'Bananas')
    expect(screen.getByText(/3 already in the fridge/)).toBeTruthy()
    click('Bought Milk')
    page.unmount()
    open()
    expect(screen.getByText('Banana')).toBeTruthy()
    expect(screen.getByText('Milk')).toBeTruthy()
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    expect(screen.getByRole('button', { name: 'Unfavourite Banana shake' })).toBeTruthy()
})

it('prevents an old edit from overwriting an item updated in another tab', () => {
    localStorage.setItem(fridgeKey, JSON.stringify(items))
    open()
    click('Edit Banana')
    field('Quantity', '7')
    const newer = [{ ...items[0], quantity: 1 }]
    localStorage.setItem(fridgeKey, JSON.stringify(newer))
    fireEvent(window, new StorageEvent('storage', { key: fridgeKey }))
    click('Save changes')
    expect(screen.getByRole('alert').textContent).toMatch(/changed/i)
    expect(JSON.parse(localStorage.getItem(fridgeKey)!)).toEqual(newer)
})

it('tracks savings only on explicit use and supports undo across views', () => {
    localStorage.setItem(fridgeKey, JSON.stringify(items))
    open()
    click('Log Banana')
    field('Outcome', 'saved')
    field('Quantity used', '2')
    field('Value saved (₹)', '25.5')
    click('Record')
    expect(screen.getByText('Qty 1')).toBeTruthy()
    click('Savings')
    expect(screen.getAllByText(/₹25.50/).length).toBeGreaterThan(0)
    click('Undo last entry')
    click('Fridge')
    expect(screen.getByText('Qty 3')).toBeTruthy()
})

it('requests alerts only by user action and can disable them', async () => {
    const permission = vi.fn().mockResolvedValue('granted')
    vi.stubGlobal('Notification', { requestPermission: permission })
    open()
    expect(permission).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText(/Daily reminders/))
    click('Enable alerts')
    await screen.findByText('Daily reminder saved.')
    click('Turn off')
    expect(screen.getByText('Browser reminders off.')).toBeTruthy()
})

it('keeps the local fridge, shopping and savings when a legacy family session exists', () => {
    sessionStorage.setItem('fruiq.family.session', JSON.stringify({ token: 'test', user: { email: 'old@example.org' } }))
    localStorage.setItem(fridgeKey, JSON.stringify(items))
    const network = vi.fn()
    vi.stubGlobal('fetch', network)
    open()
    expect(screen.queryByText('Family')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Weather' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Recipes' })).toBeNull()
    expect(screen.getByText('Banana')).toBeTruthy()
    click('Shopping')
    expect(screen.getByLabelText('Shopping item')).toBeTruthy()
    click('Savings')
    expect(network).not.toHaveBeenCalled()
})
