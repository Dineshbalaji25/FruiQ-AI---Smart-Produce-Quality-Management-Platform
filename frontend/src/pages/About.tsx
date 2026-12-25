import { Link } from 'react-router-dom'
import { ScanLine, Refrigerator, CookingPot } from 'lucide-react'

const features = [
    { name: 'Scan fruit', to: '/scan', Icon: ScanLine, text: 'Take a photo in good light. Review the visible condition and keep the details with your produce.' },
    { name: 'My Fridge', to: '/fridge', Icon: Refrigerator, text: 'Keep a list of groceries, choose check dates and record what you use or save.' },
    { name: 'Recipes', to: '/recipes', Icon: CookingPot, text: 'Find a dish for ingredients you have, then add the missing ingredients to your shopping list.' },
]

export function About() {
    return <div className="wrap content-page">
        <div className="page-heading"><div>
            <h1>About FruiQ</h1>
            <p>FruiQ helps you keep track of the produce you buy and decide what to cook next.</p>
        </div></div>
        <div className="recipe-grid">
            {features.map(({ name, to, Icon, text }) => <Link key={name} to={to} className="rounded-2xl border bg-card p-6 hover:border-primary">
                <Icon size={30} className="text-primary mb-6"/>
                <h2 className="text-2xl font-bold mb-2">{name}</h2>
                <p className="text-muted-foreground">{text}</p>
            </Link>)}
        </div>
        <section className="mt-9 max-w-3xl">
            <h2 className="text-2xl font-bold">What a photo can tell you</h2>
            <p className="my-3 text-muted-foreground">FruiQ uses a visual model to estimate fruit condition. Its results depend on the lighting, angle and visible surface. A photo cannot verify chemical treatments or confirm food safety.</p>
            <a className="underline text-primary" href="https://github.com/Dineshbalaji25/FruiQ-AI---Smart-Produce-Quality-Management-Platform">Explore the project on GitHub</a>
        </section>
    </div>
}
