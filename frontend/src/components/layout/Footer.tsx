import { Link } from 'react-router-dom'
import { Brand } from './Navbar'

export function Footer() {
    return <footer className="site-footer">
        <div className="wrap footer-grid">
            <div><Brand /><p>© {new Date().getFullYear()} FruiQ</p></div>
            <div><strong>Kitchen</strong>
                <Link to="/fridge">My Fridge</Link><Link to="/recipes">Recipes</Link>
                <Link to="/fridge?view=shopping">Shopping</Link><Link to="/fridge?view=savings">Savings</Link>
            </div>
            <div><strong>Inspect</strong>
                <Link to="/scan">Scan fruit</Link><Link to="/batch">Batch Process</Link>
                <Link to="/dashboard">Dashboard</Link>
            </div>
            <div><strong>Guides</strong>
                <Link to="/fruit-freshness-checker">Checking freshness</Link>
                <Link to="/detect-rotten-fruits">Spotting spoilage</Link>
                <Link to="/formalin-detection-fruits">Formalin and fruit</Link>
            </div>
            <div><strong>FruiQ</strong>
                <Link to="/about">About</Link><Link to="/blog">Blog</Link><Link to="/contact">Contact</Link>
            </div>
        </div>
    </footer>
}
