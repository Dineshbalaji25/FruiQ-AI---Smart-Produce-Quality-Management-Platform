// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { Navbar } from '../src/components/layout/Navbar'
import { Home } from '../src/pages/Home'
import { Fridge } from '../src/pages/Fridge'
import { KitchenProvider } from '../src/components/kitchen/KitchenProvider'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('offers My Fridge from the home page without claiming food safety for a sample photo', () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    render(<MemoryRouter><Home /></MemoryRouter>)
    expect(screen.getByRole('link', { name: 'My Fridge' }).getAttribute('href')).toBe('/fridge')
    expect(screen.getByRole('link', { name: 'All recipes' }).getAttribute('href')).toBe('/recipes')
    expect(screen.queryByText(/^SAFE$/i)).toBeNull()
})

it('opens the fridge from the mobile menu and keeps batch inspections accessible', () => {
    render(<MemoryRouter>
        <Navbar />
        <Routes>
            <Route path="/" element={null} />
            <Route path="/fridge" element={<KitchenProvider><Fridge /></KitchenProvider>} />
        </Routes>
    </MemoryRouter>)
    const menu = screen.getByRole('button', { name: 'Menu' })
    fireEvent.click(menu)
    expect(screen.getAllByRole('link', { name: 'Batch Process' })).toHaveLength(2)
    expect(screen.getAllByRole('link', { name: 'Recipes' })[1].getAttribute('href')).toBe('/recipes')
    fireEvent.click(screen.getAllByRole('link', { name: 'My Fridge' })[1])
    expect(screen.getByRole('heading', { name: 'My Fridge' })).toBeTruthy()
    expect(menu.getAttribute('aria-expanded')).toBe('false')
})
