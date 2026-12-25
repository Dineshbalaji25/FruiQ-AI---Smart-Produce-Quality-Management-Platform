export interface Conditions {
    city: string
    country: string
    condition: string
    icon: string
    humidity: number
    celsius: number
    windKph: number | null
    feelsLike: number | null
    timezone: number | null
    raining: boolean
    forecast: { end: number, rain: boolean, chance: number }[] | null
}

function cityTime(seconds: number, offset: number) {
    const d = new Date((seconds + offset) * 1000)
    return `${d.getUTCHours() % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${d.getUTCHours() < 12 ? 'AM' : 'PM'}`
}

export function rainSummary(weather: Conditions, now = Date.now() / 1000) {
    if (weather.raining) return 'Raining now'
    const offset = weather.timezone
    const periods = weather.forecast?.filter(period => period.end > now && period.end <= now + 86400)
    if (!periods?.length || offset == null) return 'Rain forecast unavailable'
    const rain = periods.find(period => period.rain)
    const last = periods[periods.length - 1].end
    if (!rain) return `No rain expected for ${Math.max(1, Math.round((last - now) / 3600))}h`
    const start = rain.end - 10800
    const tomorrow = Math.floor((start + offset) / 86400) > Math.floor((now + offset) / 86400)
    const when = start <= now ? 'by ' + cityTime(rain.end, offset)
        : (tomorrow ? 'tomorrow ' : '') + cityTime(start, offset) + ' – ' + cityTime(rain.end, offset)
    return `${rain.chance ? rain.chance + '% chance of rain' : 'Rain possible'} ${when}`
}
