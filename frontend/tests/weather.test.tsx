// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { rainSummary } from '../src/utils/weather'
import { WeatherReport } from '../src/components/home/WeatherReport'

const now = Date.UTC(2026, 2, 10, 9, 0) / 1000
const current = {
    city: 'Pune', country: 'IN', condition: 'few clouds', icon: '02d', celsius: 28,
    humidity: 80, feelsLike: 31, windKph: 9, timezone: 19800, raining: false,
    forecast: [{ end: now + 10800, rain: true, chance: 74 }],
}

afterEach(() => {
    cleanup()
    sessionStorage.clear()
    vi.unstubAllGlobals()
    vi.useRealTimers()
})

it('uses the city time zone for the next rain window, skipping past periods', () => {
    const summary = rainSummary({ ...current, forecast: [
        { end: now - 1, rain: true, chance: 100 }, ...current.forecast,
    ] }, now)
    expect(summary).toContain('74%')
    expect(summary).toContain('5:30 PM')
    expect(rainSummary({ ...current, forecast: null }, now)).toMatch(/unavailable/i)
    expect(rainSummary({ ...current, forecast: [], raining: true }, now)).toMatch(/raining now/i)
    expect(rainSummary({ ...current, forecast: [{ end:now + 10800, rain: false, chance: 0 }] }, now)).toMatch(/no rain/i)
    expect(rainSummary({ ...current, forecast: [{ end:now - 1, rain: true, chance: 98 }] }, now)).toMatch(/unavailable/i)
})

it('automatically fetches by city, keeps the IP out of FruiQ and caches successful weather', async () => {
    vi.useFakeTimers({ toFake:['Date'] })
    vi.setSystemTime(now*1000)
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ city:'Pune', country_code:'IN', ip:'192.0.2.1' }))
        .mockResolvedValueOnce(Response.json(current))
    vi.stubGlobal('fetch', fetch)
    const page = render(<WeatherReport />)
    expect(await screen.findByText(/74%/)).toBeTruthy()
    expect(screen.getByText('28°C')).toBeTruthy()
    expect(screen.getByText('80%')).toBeTruthy()
    expect(fetch.mock.calls[0][0]).toBe('https://get.geojs.io/v1/ip/geo.json')
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({city:'Pune, IN'})
    expect(JSON.stringify(sessionStorage)).not.toContain('192.0.2.1')
    page.unmount()
    render(<WeatherReport />)
    expect(await screen.findByText('28°C')).toBeTruthy()
    expect(fetch).toHaveBeenCalledTimes(2)
})

it('allows manual lookup when automatic location fails and shows partial weather', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValueOnce(Response.json({ ...current, forecast:null }))
    vi.stubGlobal('fetch', fetch)
    render(<WeatherReport />)
    fireEvent.change(await screen.findByLabelText('City'), { target:{value:'Pune'} })
    fireEvent.click(screen.getByRole('button',{name:'Show weather'}))
    expect(await screen.findByText('28°C')).toBeTruthy()
    expect(screen.getByText(/forecast unavailable/i)).toBeTruthy()
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({city:'Pune'})
    fireEvent.click(screen.getByRole('button',{name:'Change city'}))
    expect(screen.getByLabelText('City')).toBeTruthy()
})

it('uses browser geolocation for area-level weather when Detect city is clicked', async () => {
    const fetch = vi.fn()
        .mockRejectedValueOnce(new Error('ip blocked'))
        .mockResolvedValueOnce(Response.json({ ...current, city: 'Baner', forecast: null }))
    vi.stubGlobal('fetch', fetch)
    const getCurrentPosition = vi.fn((ok: PositionCallback) => ok({
        coords: { latitude: 18.559, longitude: 73.786 },
    } as GeolocationPosition))
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } })
    render(<WeatherReport />)
    fireEvent.click(await screen.findByRole('button', { name: 'Detect city' }))
    expect(await screen.findByText(/Baner/)).toBeTruthy()
    expect(getCurrentPosition).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ lat: 18.559, lon: 73.786 })
})
