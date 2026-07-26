import React from 'react';
import { Apple, Sparkles, ArrowRight, ShieldCheck, Zap, Layers, CheckCircle2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../components/common/Button';

// Home components
import { StatsBar } from '../components/home/StatsBar';
import { HowItWorks } from '../components/home/HowItWorks';
import { FruitGrid } from '../components/home/FruitGrid';
import { UserSegments } from '../components/home/UserSegments';
import { FAQAccordion } from '../components/home/FAQAccordion';
import { TrustStrip } from '../components/home/TrustStrip';
import { useLocation } from 'react-router-dom';

export function Home() {
    const { search } = useLocation();

    React.useEffect(() => {
        const params = new URLSearchParams(search);
        const id = params.get('id');
        if (id) {
            const element = document.getElementById(id);
            if (element) {
                element.scrollIntoView({ behavior: 'smooth' });
                window.history.replaceState(null, '', window.location.pathname + window.location.hash.split('?')[0]);
            }
        }
    }, [search]);

    return (
        <div className="flex flex-col min-h-screen pt-20">
            {/* HERO SECTION */}
            <div className="relative overflow-hidden pt-12 pb-20 px-4 sm:px-6 lg:px-8">
                {/* Background Glow Orbs */}
                <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] bg-gradient-to-tr from-emerald-500/20 to-teal-400/10 rounded-full blur-3xl pointer-events-none -z-10 animate-pulse" />

                <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-center justify-between gap-12">
                    {/* Left Copy */}
                    <div className="flex-1 text-center lg:text-left space-y-6">
                        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-semibold text-xs uppercase tracking-widest backdrop-blur-md shadow-sm">
                            <Sparkles className="w-4 h-4 fill-emerald-400" />
                            <span>Next-Gen Computer Vision & XAI</span>
                        </div>

                        <h1 className="text-5xl sm:text-6xl lg:text-7xl font-black tracking-tight text-foreground leading-[1.08]">
                            Smart Produce <br />
                            <span className="bg-clip-text text-transparent bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500">
                                Quality Intelligence
                            </span>
                        </h1>

                        <p className="text-lg sm:text-xl text-muted-foreground leading-relaxed max-w-2xl mx-auto lg:mx-0 font-medium">
                            Detect freshness, rotten defects, and chemical formalin contamination in 3 seconds using EfficientNetV2 neural networks and Explainable AI.
                        </p>

                        <div className="flex flex-col sm:flex-row gap-4 justify-center lg:justify-start pt-2 w-full sm:w-auto">
                            <Button asChild size="lg" className="bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white font-bold text-lg h-14 px-8 rounded-2xl shadow-xl shadow-emerald-500/25 group">
                                <Link to="/scan" className="flex items-center gap-2">
                                    <span>Instant AI Scan</span>
                                    <ArrowRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                                </Link>
                            </Button>
                            <Button asChild variant="outline" size="lg" className="text-lg h-14 px-8 rounded-2xl border-border/80 hover:bg-muted font-bold">
                                <Link to="/batch">Batch Processing</Link>
                            </Button>
                        </div>

                        <div className="flex items-center justify-center lg:justify-start gap-6 pt-4 text-xs font-semibold text-muted-foreground">
                            <span className="flex items-center gap-1.5"><ShieldCheck className="w-4 h-4 text-emerald-500" /> 100% Non-Destructive</span>
                            <span className="flex items-center gap-1.5"><Zap className="w-4 h-4 text-teal-500" /> Real-time Inference</span>
                            <span className="flex items-center gap-1.5"><Layers className="w-4 h-4 text-cyan-500" /> PDF QC Reports</span>
                        </div>
                    </div>

                    {/* Right Interactive Floating Preview Card */}
                    <div className="w-full max-w-md lg:max-w-lg relative group">
                        <div className="absolute -inset-1 bg-gradient-to-r from-emerald-500 to-teal-500 rounded-3xl blur-xl opacity-30 group-hover:opacity-50 transition duration-500" />
                        
                        <div className="relative glass-card border border-white/20 dark:border-white/10 rounded-3xl p-6 shadow-2xl space-y-6">
                            <div className="flex items-center justify-between border-b border-border/60 pb-4">
                                <div className="flex items-center gap-3">
                                    <div className="p-2.5 bg-emerald-500/10 rounded-xl border border-emerald-500/20">
                                        <Apple className="w-6 h-6 text-emerald-500" />
                                    </div>
                                    <div>
                                        <h4 className="font-bold text-sm text-foreground">Royal Gala Apple</h4>
                                        <p className="text-xs text-muted-foreground">Batch ID: #QC-8941A</p>
                                    </div>
                                </div>
                                <span className="px-3 py-1 bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 font-extrabold text-sm rounded-full">
                                    Grade A
                                </span>
                            </div>

                            {/* Mock Scanner Viewport */}
                            <div className="relative h-48 bg-neutral-900 rounded-2xl overflow-hidden border border-white/10 flex items-center justify-center">
                                <img 
                                    src="https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6?auto=format&fit=crop&w=600&q=80" 
                                    alt="Apple Scan" 
                                    className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 bg-emerald-500/10" />
                                <div className="absolute inset-x-0 h-1 bg-emerald-400 shadow-[0_0_15px_#10b981] animate-scan-laser" />
                                <div className="absolute top-3 left-3 bg-black/60 backdrop-blur-md px-2.5 py-1 rounded-md text-[10px] font-mono text-emerald-400 flex items-center gap-1.5 border border-white/10">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
                                    <span>AI CONFIDENCE: 98.4%</span>
                                </div>
                            </div>

                            {/* Metrics Grid */}
                            <div className="grid grid-cols-2 gap-3">
                                <div className="p-3 rounded-xl bg-muted/50 border border-border/50">
                                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">Freshness Index</span>
                                    <span className="text-xl font-black text-foreground">96.5<span className="text-xs text-muted-foreground font-medium">/100</span></span>
                                </div>
                                <div className="p-3 rounded-xl bg-muted/50 border border-border/50">
                                    <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">Formalin Check</span>
                                    <span className="text-xl font-black text-emerald-500 flex items-center gap-1">
                                        <CheckCircle2 className="w-4 h-4" /> SAFE
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* COMPONENT 1: Stats Bar */}
            <StatsBar />

            {/* COMPONENT 7: Trust Logo Strip */}
            <TrustStrip />

            {/* COMPONENT 2: How It Works */}
            <div className="bg-muted/30 border-y border-border/60">
                <HowItWorks />
            </div>

            {/* COMPONENT 4: User Segment Selector */}
            <UserSegments />

            {/* COMPONENT 3: Fruit Grid */}
            <div className="bg-muted/30 border-y border-border/60">
                <FruitGrid />
            </div>

            {/* COMPONENT 6: FAQ Accordion */}
            <FAQAccordion />

            {/* BOTTOM CTA */}
            <div className="w-full relative overflow-hidden bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white py-24 px-4 text-center">
                <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-white/10 via-transparent to-transparent pointer-events-none" />
                <div className="max-w-3xl mx-auto space-y-6 relative z-10">
                    <h2 className="text-4xl sm:text-5xl font-black tracking-tight">Ready to Inspect Produce with AI?</h2>
                    <p className="text-lg opacity-90 leading-relaxed font-medium max-w-xl mx-auto">
                        Automate quality control, eliminate spoiled stock, and generate verified inspection reports in seconds.
                    </p>
                    <Button asChild size="lg" className="text-lg h-15 px-10 bg-white text-emerald-700 hover:bg-emerald-50 font-extrabold rounded-2xl shadow-2xl">
                        <Link to="/scan" className="flex items-center gap-2">
                            <span>Start Instant Inspection</span>
                            <Sparkles className="w-5 h-5 fill-emerald-600 text-emerald-600" />
                        </Link>
                    </Button>
                </div>
            </div>
        </div>
    );
}
