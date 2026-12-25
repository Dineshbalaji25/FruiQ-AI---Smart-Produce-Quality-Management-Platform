import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { Menu, ScanLine, X } from 'lucide-react'

const links = [
    ['/', 'Home'], ['/fridge', 'My Fridge'], ['/recipes', 'Recipes'],
    ['/batch', 'Batch Process'], ['/dashboard', 'Dashboard'],
]

export function Brand({ onClick }: { onClick?: () => void }) {
    return <Link to="/" className="brand" onClick={onClick} aria-label="FruiQ home">
        <img src="/fruiq.svg" width="40" height="44" alt="" />FruiQ
    </Link>
}

export function Navbar() {
    const [open, setOpen] = useState(false)
    const location = useLocation()
    useEffect(() => {
        if (typeof document !== 'undefined') document.documentElement.scrollTop = 0
    }, [location.pathname])
    const items = links.map(([to, text]) =>
        <NavLink key={to} to={to} end onClick={() => setOpen(false)}>{text}</NavLink>)
    return <header className="site-nav" onKeyDown={event => {
        if (event.key === 'Escape') setOpen(false)
    }}>
        <div className="wrap nav-inner">
            <Brand onClick={() => setOpen(false)} />
            <nav aria-label="Main" className="nav-wide">{items}</nav>
            <Link to="/scan" className="action" onClick={() => setOpen(false)}><ScanLine size={19} />Scan fruit</Link>
            <button type="button" aria-label="Menu" aria-expanded={open} className="nav-toggle"
                onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
        </div>
        {open && <nav aria-label="Mobile" className="nav-small">{items}</nav>}
    </header>
}
