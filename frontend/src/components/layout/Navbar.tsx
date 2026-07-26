import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Apple, ShoppingCart, Store, Utensils, Shield, ChevronDown, Menu, X, Sparkles, Activity, Layers } from 'lucide-react';
import { Button } from '../common/Button';

export function Navbar() {
    const [isOpen, setIsOpen] = useState(false);
    const [solutionsOpen, setSolutionsOpen] = useState(false);
    const location = useLocation();

    const solutions = [
        { name: 'Consumers', icon: <ShoppingCart className="w-5 h-5 text-emerald-400" />, desc: 'Instant safety & freshness verification before buying', id: 'consumers' },
        { name: 'Vendors & Traders', icon: <Store className="w-5 h-5 text-emerald-400" />, desc: 'Verify produce inventory quality before bulk sales', id: 'vendors' },
        { name: 'Restaurants & Kitchens', icon: <Utensils className="w-5 h-5 text-emerald-400" />, desc: 'Screen incoming batch shipments for kitchen safety', id: 'restaurants' },
        { name: 'Food Quality Inspectors', icon: <Shield className="w-5 h-5 text-emerald-400" />, desc: 'Rapid optical screening without lab reagents', id: 'inspectors' },
    ];

    const isActive = (path: string) => location.pathname === path;

    return (
        <nav className="fixed top-0 w-full z-50 glass-nav border-b border-border/50 transition-all duration-300">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="flex justify-between items-center h-20">
                    <div className="flex items-center gap-3">
                        <Link to="/" className="flex items-center gap-3 group">
                            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-tr from-emerald-500 to-teal-400 p-2 shadow-lg shadow-emerald-500/25 group-hover:scale-105 transition-transform duration-300">
                                <Apple className="w-6 h-6 text-white" />
                                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                                    <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                                </span>
                            </div>
                            <div className="flex flex-col">
                                <span className="text-2xl font-black tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-foreground via-foreground/90 to-primary">
                                    FruiQ<span className="text-emerald-500">.AI</span>
                                </span>
                                <span className="text-[10px] uppercase font-bold tracking-widest text-muted-foreground -mt-1">Quality Intelligence</span>
                            </div>
                        </Link>
                    </div>

                    <div className="hidden md:flex items-center space-x-7">
                        <div className="relative group"
                            onMouseEnter={() => setSolutionsOpen(true)}
                            onMouseLeave={() => setSolutionsOpen(false)}>
                            <button className="flex items-center gap-1.5 text-sm font-semibold text-foreground/80 hover:text-primary transition-colors py-2">
                                <span>Solutions</span>
                                <ChevronDown className="w-4 h-4 transition-transform group-hover:rotate-180 duration-200" />
                            </button>

                            {solutionsOpen && (
                                <div className="absolute top-full left-1/2 -translate-x-1/2 w-[620px] bg-card/95 backdrop-blur-2xl border border-border/80 shadow-2xl rounded-2xl p-4 grid grid-cols-2 gap-3 mt-1 animate-in fade-in slide-in-from-top-2 duration-200">
                                    {solutions.map((sol) => (
                                        <Link key={sol.name} to={`/?id=${sol.id}`} className="flex items-start gap-3.5 p-3 rounded-xl hover:bg-primary/10 transition-colors border border-transparent hover:border-primary/20">
                                            <div className="mt-0.5 bg-emerald-500/10 p-2.5 rounded-lg border border-emerald-500/20">
                                                {sol.icon}
                                            </div>
                                            <div>
                                                <div className="font-bold text-sm text-foreground">{sol.name}</div>
                                                <div className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{sol.desc}</div>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </div>

                        <Link to="/about" className={`text-sm font-semibold transition-colors ${isActive('/about') ? 'text-primary' : 'text-foreground/80 hover:text-primary'}`}>About</Link>
                        <Link to="/blog" className={`text-sm font-semibold transition-colors ${isActive('/blog') ? 'text-primary' : 'text-foreground/80 hover:text-primary'}`}>Blog</Link>

                        <div className="flex items-center gap-4 pl-6 border-l border-border/60">
                            <Link to="/dashboard" className={`flex items-center gap-1.5 text-sm font-semibold transition-colors ${isActive('/dashboard') ? 'text-primary' : 'text-foreground/80 hover:text-primary'}`}>
                                <Activity className="w-4 h-4 text-emerald-500" />
                                <span>Dashboard</span>
                            </Link>
                            <Link to="/batch" className={`flex items-center gap-1.5 text-sm font-semibold transition-colors ${isActive('/batch') ? 'text-primary' : 'text-foreground/80 hover:text-primary'}`}>
                                <Layers className="w-4 h-4 text-teal-500" />
                                <span>Batch Process</span>
                            </Link>
                            <Button asChild size="sm" className="bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 shadow-md shadow-emerald-500/20 text-white font-bold rounded-xl px-5">
                                <Link to="/scan" className="flex items-center gap-1.5">
                                    <Sparkles className="w-4 h-4 fill-white" />
                                    <span>AI Scan</span>
                                </Link>
                            </Button>
                        </div>
                    </div>

                    <div className="md:hidden flex items-center">
                        <button onClick={() => setIsOpen(!isOpen)} className="p-2 text-foreground rounded-lg hover:bg-muted">
                            {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
                        </button>
                    </div>
                </div>
            </div>

            {/* Mobile Menu */}
            {isOpen && (
                <div className="md:hidden bg-card/95 backdrop-blur-2xl border-b border-border p-5 space-y-4 animate-in slide-in-from-top duration-300">
                    <div className="text-xs font-bold uppercase tracking-widest text-muted-foreground px-2 mb-2">Inspection Solutions</div>
                    {solutions.map((sol) => (
                        <Link key={sol.name} to={`/?id=${sol.id}`} className="flex items-center gap-3 px-2 py-2 text-sm text-foreground/90 hover:text-primary font-medium" onClick={() => setIsOpen(false)}>
                            {sol.icon}
                            <span>{sol.name}</span>
                        </Link>
                    ))}
                    <div className="border-t border-border/60 my-2"></div>
                    <Link to="/about" className="block px-2 py-2 text-foreground font-medium" onClick={() => setIsOpen(false)}>About Platform</Link>
                    <Link to="/blog" className="block px-2 py-2 text-foreground font-medium" onClick={() => setIsOpen(false)}>Blog & Insights</Link>
                    <Link to="/dashboard" className="block px-2 py-2 text-foreground font-medium" onClick={() => setIsOpen(false)}>Dashboard Analytics</Link>
                    <Link to="/batch" className="block px-2 py-2 text-foreground font-medium" onClick={() => setIsOpen(false)}>Batch Process</Link>
                    <Button asChild className="w-full mt-4 bg-gradient-to-r from-emerald-500 to-teal-500 text-white font-bold" onClick={() => setIsOpen(false)}>
                        <Link to="/scan">Scan Fruit Now</Link>
                    </Button>
                </div>
            )}
        </nav>
    );
}
