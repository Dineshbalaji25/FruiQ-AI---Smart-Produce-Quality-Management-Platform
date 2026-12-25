import { ArrowRight, Clock3, Refrigerator, ScanLine, Sprout } from 'lucide-react'
import { Link } from 'react-router-dom'
import { WeatherReport } from '../components/home/WeatherReport'
import { FAQAccordion } from '../components/home/FAQAccordion'
import { featured, recipes } from '../utils/recipes'

export function Home() {
    return <div className="wrap home">
        <section className="home-hero">
            <div className="hero-copy">
                <p className="eyebrow"><Sprout size={18} />Smart produce care</p>
                <h1>Fresher food.<br /><em>Less waste.</em></h1>
                <p className="hero-description">Check fruit freshness with a photo, track what’s in your fridge and find recipes to use it up.</p>
                <div className="hero-actions">
                    <Link className="action" to="/scan"><ScanLine size={21} />Scan fruit</Link>
                    <Link className="action secondary-action" to="/fridge"><Refrigerator size={19} />My Fridge</Link>
                </div>
            </div>
        </section>
        <WeatherReport />
        <section className="featured">
            <div className="section-heading">
                <h2>Quick recipes</h2>
                <Link to="/recipes">All recipes <ArrowRight size={18} /></Link>
            </div>
            <div className="feature-grid">
                {featured.map((name, index) => {
                    const recipe = recipes.find(item => item.name === name)!
                    return <Link key={name} className="feature" to={'/recipes?dish=' + encodeURIComponent(name)}>
                        <div className={'dish dish-' + index} />
                        <div className="feature-info"><h3>{name}</h3><span><Clock3 size={15}/>{recipe.minutes} min</span></div>
                    </Link>
                })}
            </div>
        </section>
        <FAQAccordion />
    </div>
}
