import { useEffect, useState } from 'react'
import { ChevronDown, CloudRain, Droplets, LocateFixed, MapPin, Thermometer, Wind, X } from 'lucide-react'
import { ApiError, request } from '../../utils/kitchen'

import { rainSummary, type Conditions } from '../../utils/weather'

const interval = 15 * 60 * 1000
const cacheKey = 'fruiq.weather.v1'

interface Cache {
    city: string
    time: number
    manual: boolean
    weather: Conditions
}

function cached(): Cache | null {
    try {
        const entry = JSON.parse(sessionStorage.getItem(cacheKey) || 'null')
        if (typeof entry?.city === 'string' && typeof entry.weather?.city === 'string' && Number.isFinite(entry.time)) return entry
    } catch { /* Browsers may block tab storage. */ }
    return null
}

async function locateByGps(): Promise<{ lat: number; lon: number } | null> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return null
    return new Promise(resolve => {
        navigator.geolocation.getCurrentPosition(
            pos => {
                const { latitude: lat, longitude: lon } = pos.coords
                if (Number.isFinite(lat) && Number.isFinite(lon)) resolve({ lat, lon })
                else resolve(null)
            },
            () => resolve(null),
            { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 },
        )
    })
}

async function locate() {
    const response = await fetch('https://get.geojs.io/v1/ip/geo.json', {
        credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw new Error()
    const { city, country_code: country } = await response.json()
    if (typeof city !== 'string' || !city.trim()) throw new Error()
    return /^[A-Z]{2}$/.test(country) ? city + ', ' + country : city
}

function WeatherIcon({ icon = '' }: { icon: string }) {
    const night = icon.endsWith('n')
    const clear = icon.startsWith('01')
    const rain = ['09', '10', '11'].includes(icon.slice(0, 2))
    return <svg className="weather-symbol" viewBox="0 0 72 66" fill="none" aria-hidden="true">
        {(clear || ['02', '03', '10'].includes(icon.slice(0, 2))) &&
            <g transform={clear ? 'translate(36 33)' : 'translate(26 24)'}>
                {night ? <path fill="#e5af57" d="M6 -17a18 18 0 1 0 12 21A16 16 0 0 1 6 -17"/> :
                    <g transform={clear ? 'scale(1.3)' : ''}>
                        {Array.from({length: 8}, (_, i) => <path key={i} transform={`rotate(${45*i})`} stroke="#ed9f21" strokeWidth="3" strokeLinecap="round" d="M0 -18v-4"/>)}
                        <circle r="14" fill="#ffbe37"/>
                    </g>}
            </g>}
        {!clear && <path d="M20 53a12 12 0 1 1 3-24 18 18 0 0 1 34 2 11 11 0 0 1 0 22Z"
            fill={rain ? '#9fbcd4' : '#d6e7f6'} stroke="#85adc8" strokeWidth="1.6" />}
        {rain && <path stroke="#3283c1" strokeWidth="3" strokeLinecap="round" d="m26 57-3 6m17-6-3 6m17-6-3 6" />}
    </svg>
}

export function WeatherReport() {
    const [initial] = useState(cached)
    const [report, setReport] = useState<Conditions | null>(() =>
        initial && Date.now() - initial.time < interval ? initial.weather : null)
    const [query, setQuery] = useState({ city: initial?.manual ? initial.city : '', gps: false, refresh: false })
    const [city, setCity] = useState(initial?.city ?? '')
    const [editing, setEditing] = useState(false)
    const [pending, setPending] = useState(!report)
    const [error, setError] = useState('')
    const [now, setNow] = useState(() => Date.now() / 1000)

    useEffect(() => {
        let active = true
        let timer: number
        async function update() {
            let target = query.city
            let payload: { city: string } | { lat: number; lon: number } | null = null
            setPending(true)
            setError('')
            try {
                if (target) {
                    payload = { city: target }
                } else {
                    const coords = query.gps ? await locateByGps() : null
                    if (!active) return
                    if (coords) {
                        payload = coords
                    } else {
                        target = await locate()
                        if (!active) return
                        payload = { city: target }
                    }
                }
                const weather = await request<Conditions>('kitchen/weather', 'POST', undefined, payload, 35000)
                if (!active) return
                if (!weather?.city || !Number.isFinite(weather.celsius)) throw new Error()
                const label = target || [weather.city, weather.country].filter(Boolean).join(', ')
                setReport(weather)
                setNow(Date.now() / 1000)
                setCity(label)
                setEditing(false)
                const entry: Cache = { manual: !!query.city, city: label, time: Date.now(), weather }
                try { sessionStorage.setItem(cacheKey, JSON.stringify(entry)) } catch { /* Optional cache */ }
            } catch (err) {
                if (!active) return
                setReport(null)
                setEditing(true)
                setError(err instanceof ApiError ? err.message : target
                    ? 'Weather is unavailable. Try again or enter another city.'
                    : 'Could not detect your location. Allow location access or enter your city.')
            } finally {
                if (active) {
                    setPending(false)
                    timer = window.setTimeout(update, interval)
                }
            }
        }
        const delay = initial && !query.refresh ? Math.max(0, initial.time + interval - Date.now()) : 0
        timer = window.setTimeout(update, delay)
        const tick = window.setInterval(() => setNow(Date.now() / 1000), 60000)
        return () => { active = false; clearTimeout(timer); clearInterval(tick) }
    }, [initial, query])

    const forecast = report && rainSummary(report, now)
    return <section className="weather-report" aria-label="Local weather" aria-live="polite">
        {!report && pending && <div className="weather-loading"><CloudRain size={24}/>Checking local weather…</div>}
        {report && <div className="conditions">
            <div className="weather-local">
                <WeatherIcon icon={report.icon} />
                <div>
                    <button type="button" aria-label="Change city" aria-expanded={editing} onClick={() => setEditing(!editing)}>
                        <MapPin size={15} />{[report.city, report.country].filter(Boolean).join(', ')}<ChevronDown size={15} />
                    </button>
                    <div className="weather-temp"><strong>{Math.round(report.celsius)}°C</strong><span>{report.condition}</span></div>
                </div>
            </div>
            <dl>
                {report.feelsLike != null && <div><dt><Thermometer/>Feels like</dt><dd>{Math.round(report.feelsLike)}°C</dd></div>}
                <div><dt><Droplets/>Humidity</dt><dd>{report.humidity}%</dd></div>
                {report.windKph != null && <div><dt><Wind/>Wind</dt><dd>{report.windKph} km/h</dd></div>}
            </dl>
            <div className="rain-outlook"><CloudRain size={26}/><div><span>Rain outlook</span><strong>{forecast}</strong></div></div>
        </div>}
        {editing && <div className="weather-edit">
            <div><b>{error || 'Change location'}</b>
                <p>Detect uses your browser location for local area weather, with GeoJS IP fallback.</p>
            </div>
            <form onSubmit={e => { e.preventDefault(); if (city.trim()) setQuery({city: city.trim(), gps: false, refresh: true}) }}>
                <input required aria-label="City" maxLength={60} value={city} placeholder="City or area, e.g. Baner, Pune" onChange={e => setCity(e.target.value)}/>
                <button className="action" disabled={pending || !city.trim()}>Show weather</button>
                <button type="button" aria-label="Detect city" title="Detect my area" disabled={pending}
                    onClick={() => setQuery({city:'', gps: true, refresh: true})}><LocateFixed size={20}/></button>
                {report && <button type="button" aria-label="Close" onClick={() => setEditing(false)}><X size={18}/></button>}
            </form>
        </div>}
    </section>
}
