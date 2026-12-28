// @vitest-environment jsdom
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent } from '@testing-library/react'
import { Recipes } from '../src/components/kitchen/Recipes'
import { Fridge } from '../src/pages/Fridge'
import { KitchenProvider } from '../src/components/kitchen/KitchenProvider'
import { fridgeKey } from '../src/utils/fridge'

function open() {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    render(<MemoryRouter><KitchenProvider><Routes>
        <Route path="/" element={<><Link to="/recipes">Recipes</Link><Fridge /></>} />
        <Route path="/fridge" element={<Fridge />} />
        <Route path="/recipes" element={<Recipes />} />
    </Routes></KitchenProvider></MemoryRouter>)
    return fetch
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const field = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
const photo = () => fireEvent.change(screen.getByLabelText('Receipt photo'), {
    target: { files: [new File(['abc'], 'shop.jpg', { type: 'image/jpeg' })] },
})

afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    localStorage.clear()
    sessionStorage.clear()
})

it('uploads only the receipt and saves only reviewed names and quantities', async () => {
    const fetch = open()
    click('Scan receipt')
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockResolvedValueOnce(Response.json({ items: [
        { name: 'Appl', quantity: 1, price: '21.00', measure: '500g' },
        { name: 'Paper', quantity: 1, price: '1.00', measure: '' },
    ] }))
    photo()
    await screen.findByDisplayValue('Appl')
    const [url, request] = fetch.mock.calls[0]
    expect(url).toMatch(/kitchen\/receipt$/)
    expect([...request.body.keys()]).toEqual(['image'])
    expect(request.headers['Content-Type']).toBeUndefined()
    expect(localStorage.getItem(fridgeKey)).toBeNull()
    field('Name for row 1', 'Apple')
    field('Quantity for row 1', '0')
    fireEvent.click(screen.getByLabelText('Include row 2'))
    expect((screen.getByRole('button', { name: 'Add to fridge' }) as HTMLButtonElement).disabled).toBe(true)
    field('Quantity for row 1', '2')
    click('Add to fridge')
    expect(JSON.parse(localStorage.getItem(fridgeKey)!)).toEqual([
        { id: expect.any(String), name: 'Apple', quantity: 2, checkOn: '' },
    ])
    expect(screen.queryByDisplayValue('Apple')).toBeNull()
})

it('leaves manual entry available after a failed scan', async () => {
    const fetch = open()
    fetch.mockResolvedValueOnce(Response.json({ error: 'No priced items found.' }, { status: 422 }))
    click('Scan receipt')
    photo()
    expect((await screen.findByRole('alert')).textContent).toContain('No priced items')
    field('Produce name', 'Pear')
    click('Save item')
    expect(screen.getByText('Pear')).toBeTruthy()
})

it('shows matching USDA foods only on explicit lookup', async () => {
    const fetch = open()
    click('Nutrition')
    field('Food name', 'Banana')
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockResolvedValueOnce(Response.json({ foods: [
        { description: 'Bananas, raw', fdcId: 4, kcal: 89, protein: 1.1, fat: 0.3, carbs: 23 },
        { description: 'Banana chips', fdcId: 5, kcal: 519, protein: null, fat: 34, carbs: 58 },
    ] }))
    click('Find food')
    expect(await screen.findByText('89 kcal')).toBeTruthy()
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ food: 'Banana' })
    field('USDA match', '5')
    expect(screen.getByText('519 kcal')).toBeTruthy()
    expect(screen.queryByText('Weather')).toBeNull()
})

it('sends only selected ingredients and language, then offers missing ingredients', async () => {
    localStorage.setItem(fridgeKey, JSON.stringify(['Banana', 'Apple'].map(name => ({
        name, id: name, quantity: 3, checkOn: '2026-12-30',
    }))))
    const fetch = open()
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    click('Create a recipe')
    fireEvent.click(screen.getByLabelText('Banana'))
    field('Recipe language', 'Hindi')
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockResolvedValueOnce(Response.json({
        name: 'केले का शेक', minutes: 5, provider: 'Groq', ingredients: ['Banana', 'Milk'], steps: ['मिलाएँ।'],
    }))
    click('Generate recipe')
    expect(await screen.findByText('केले का शेक')).toBeTruthy()
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ ingredients: ['Banana'], language: 'Hindi' })
    click('Add Milk to shopping')
    fireEvent.click(screen.getByRole('link', { name: 'Shopping list' }))
    expect(screen.getByText('Milk')).toBeTruthy()
})

it('searches any custom recipe on explicit submit and offers missing ingredients', async () => {
    const fetch = open()
    fireEvent.click(screen.getByRole('link', { name: 'Recipes' }))
    field('Search recipes', 'Paneer butter masala')
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockResolvedValueOnce(Response.json({
        name: 'Paneer butter masala', minutes: 30, provider: 'Gemini',
        ingredients: ['Paneer', 'Tomato'], steps: ['Cook gravy.', 'Simmer paneer.'],
    }))
    click('Find recipe')
    expect(await screen.findByText('Cook gravy.')).toBeTruthy()
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ query: 'Paneer butter masala', language: 'English' })
    click('Add Paneer, Tomato to shopping')
    fireEvent.click(screen.getByRole('link', { name: 'Shopping list' }))
    expect(screen.getByText('Paneer')).toBeTruthy()
})
