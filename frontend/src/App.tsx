import { lazy, Suspense } from 'react'
import { HashRouter as Router, Routes, Route } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import { LandingLayout } from './components/layout/LandingLayout'
import { KitchenProvider } from './components/kitchen/KitchenProvider'
import { Home } from './pages/Home'

const Scan = lazy(() => import('./pages/Scan').then(m => ({ default: m.Scan })))
const Recipes = lazy(() => import('./components/kitchen/Recipes').then(m => ({ default: m.Recipes })))
const Fridge = lazy(() => import('./pages/Fridge').then(m => ({ default: m.Fridge })))
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })))
const BatchProcess = lazy(() => import('./pages/BatchProcess').then(m => ({ default: m.BatchProcess })))
const About = lazy(() => import('./pages/About').then(m => ({ default: m.About })))
const Contact = lazy(() => import('./pages/Contact').then(m => ({ default: m.Contact })))
const Blog = lazy(() => import('./pages/Blog').then(m => ({ default: m.Blog })))
const DetectRottenFruits = lazy(() => import('./pages/DetectRottenFruits').then(m => ({ default: m.DetectRottenFruits })))
const FruitFreshnessChecker = lazy(() => import('./pages/FruitFreshnessChecker').then(m => ({ default: m.FruitFreshnessChecker })))
const FormalinDetection = lazy(() => import('./pages/FormalinDetection').then(m => ({ default: m.FormalinDetection })))

function App() {
    return <>
        <Router>
            <KitchenProvider>
                <LandingLayout>
                    <Suspense fallback={<div role="status" className="wrap content-page">Loading…</div>}>
                        <Routes>
                            <Route path="/" element={<Home />} />
                            <Route path="/scan" element={<Scan />} />
                            <Route path="/recipes" element={<Recipes />} />
                            <Route path="/fridge" element={<Fridge />} />
                            <Route path="/batch" element={<BatchProcess />} />
                            <Route path="/dashboard" element={<Dashboard />} />
                            <Route path="/about" element={<About />} />
                            <Route path="/contact" element={<Contact />} />
                            <Route path="/blog" element={<Blog />} />
                            <Route path="/detect-rotten-fruits" element={<DetectRottenFruits />} />
                            <Route path="/fruit-freshness-checker" element={<FruitFreshnessChecker />} />
                            <Route path="/formalin-detection-fruits" element={<FormalinDetection />} />
                        </Routes>
                    </Suspense>
                </LandingLayout>
            </KitchenProvider>
        </Router>
        <Analytics />
        <SpeedInsights />
    </>
}

export default App
