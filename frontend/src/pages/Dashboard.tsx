import React, { useEffect, useState } from 'react';
import { Apple, Activity, ShieldAlert, Zap, TrendingUp } from 'lucide-react';
import api from '../services/api';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, PieChart as RechartsPieChart, Pie, Cell, Legend } from 'recharts';

interface DashboardStats {
    total_predictions: number;
    accuracy: number | null;
    accuracy_verified?: boolean;
    average_confidence: number;
    class_distribution: {
        fresh: number;
        rotten: number;
        formalin: number;
    };
    trend_data: { date: string; scans: number }[];
}

const COLORS = ['#10b981', '#f59e0b', '#ef4444']; // Emerald, Amber, Red

export function Dashboard() {
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const fetchStats = async () => {
            try {
                const response = await api.get('/api/v1/stats');
                setStats(response.data);
            } catch (error) {
                console.error("Failed to fetch dashboard stats", error);
            } finally {
                setLoading(false);
            }
        };
        fetchStats();
    }, []);

    if (loading) {
        return <div className="flex h-[80vh] items-center justify-center animate-pulse text-muted-foreground font-medium">Loading AI metrics...</div>;
    }

    if (!stats) {
        return (
            <div className="flex h-[80vh] flex-col items-center justify-center text-muted-foreground font-medium space-y-4">
                <ShieldAlert className="w-12 h-12 text-destructive/50" />
                <p>Unable to synchronize with the AI analysis engine.</p>
                <p className="text-xs">The statistics endpoint might be temporarily unavailable or misconfigured.</p>
                <button
                    onClick={() => window.location.reload()}
                    className="mt-4 px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm font-bold shadow-sm"
                >
                    Retry Connection
                </button>
            </div>
        );
    }

    const pieData = [
        { name: 'Fresh', value: stats.class_distribution.fresh },
        { name: 'Rotten', value: stats.class_distribution.rotten },
        { name: 'Formalin (Unsafe)', value: stats.class_distribution.formalin }
    ];

    return (
        <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-8 animate-in fade-in duration-500 pt-20">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h2 className="text-3xl sm:text-4xl font-black tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-foreground via-foreground/90 to-primary">
                        Real-Time Quality Analytics
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1 font-medium">
                        Live monitoring of produce freshness distributions, safety violations, and model confidence metrics
                    </p>
                </div>
            </div>

            {/* Overview Stats */}
            <div className="grid md:grid-cols-4 gap-6">
                <div className="glass-card rounded-3xl p-6 border border-border/80 shadow-xl hover:border-emerald-500/50 transition-all">
                    <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total Inspections</h3>
                        <div className="p-2 bg-emerald-500/10 rounded-xl">
                            <Activity className="w-5 h-5 text-emerald-500" />
                        </div>
                    </div>
                    <div className="text-4xl font-black mt-3 text-foreground tracking-tight">{stats.total_predictions.toLocaleString()}</div>
                    <p className="text-xs font-semibold text-emerald-500 mt-2 flex items-center gap-1">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" /> Live synchronized
                    </p>
                </div>

                <div className="glass-card rounded-3xl p-6 border border-border/80 shadow-xl hover:border-yellow-500/50 transition-all">
                    <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">System Accuracy</h3>
                        <div className="p-2 bg-amber-500/10 rounded-xl">
                            <Zap className="w-5 h-5 text-amber-500" />
                        </div>
                    </div>
                    <div className="text-4xl font-black mt-3 text-foreground tracking-tight">
                        {stats.accuracy !== null && stats.accuracy !== undefined ? `${stats.accuracy}%` : 'N/A'}
                    </div>
                    <p className="text-xs font-semibold text-amber-500 mt-2">
                        {stats.accuracy_verified ? 'Evaluated Test Accuracy' : 'EfficientNetV2 (Pending Eval)'}
                    </p>
                </div>

                <div className="glass-card rounded-3xl p-6 border border-border/80 shadow-xl hover:border-emerald-500/50 transition-all">
                    <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Fresh Stock Ratio</h3>
                        <div className="p-2 bg-emerald-500/10 rounded-xl">
                            <Apple className="w-5 h-5 text-emerald-500" />
                        </div>
                    </div>
                    <div className="text-4xl font-black mt-3 text-foreground tracking-tight">{stats.class_distribution.fresh.toLocaleString()}</div>
                    <p className="text-xs font-semibold text-emerald-500 mt-2">
                        {stats.total_predictions > 0
                            ? Math.round((stats.class_distribution.fresh / stats.total_predictions) * 100)
                            : 0}% Passed QC
                    </p>
                </div>

                <div className="glass-card rounded-3xl p-6 border border-destructive/30 shadow-xl bg-gradient-to-br from-card to-destructive/5 hover:border-destructive/60 transition-all">
                    <div className="flex items-center justify-between">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Formalin Flagged</h3>
                        <div className="p-2 bg-destructive/10 rounded-xl">
                            <ShieldAlert className="w-5 h-5 text-destructive" />
                        </div>
                    </div>
                    <div className="text-4xl font-black mt-3 text-destructive tracking-tight">{stats.class_distribution.formalin.toLocaleString()}</div>
                    <p className="text-xs font-semibold text-destructive mt-2">Harmful Chemical Risks Flagged</p>
                </div>
            </div>

            {/* Custom Dynamic Intelligence Feature */}
            <div className="glass-card rounded-3xl p-6 border border-emerald-500/30 shadow-2xl bg-gradient-to-r from-emerald-500/10 via-card to-card">
                <div className="flex items-center gap-5">
                    <div className="bg-gradient-to-tr from-emerald-500 to-teal-400 p-4 rounded-2xl shadow-lg shadow-emerald-500/25">
                        <TrendingUp className="w-8 h-8 text-white" />
                    </div>
                    <div className="flex-1">
                        <h3 className="text-xl font-extrabold text-foreground">AI Neural Network Confidence Calibration</h3>
                        <p className="text-xs text-muted-foreground mt-0.5 font-medium">Real-time softmax probability score distribution across produce inspection batches.</p>
                        <div className="mt-4 bg-muted/60 h-3.5 rounded-full overflow-hidden relative border border-border/40">
                            <div
                                className="absolute top-0 left-0 h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-1000 ease-out shadow-[0_0_12px_#10b981]"
                                style={{ width: `${stats.average_confidence * 100}%` }}
                            />
                        </div>
                        <div className="flex justify-between mt-2 text-xs font-extrabold">
                            <span className="text-muted-foreground">0% Baseline</span>
                            <span className="text-emerald-500">{Math.round(stats.average_confidence * 100)}% Mean Model Certainty</span>
                            <span className="text-muted-foreground">100% Ideal</span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="grid md:grid-cols-2 gap-8">
                {/* Trend Chart */}
                <div className="glass-card rounded-3xl p-6 border border-border/80 shadow-xl flex flex-col min-h-[420px]">
                    <h3 className="text-lg font-black text-foreground mb-6">Inspection Scan Volume (7-Day Stream)</h3>
                    <div className="w-full min-h-[320px]">
                        <ResponsiveContainer width="100%" height={320}>
                            <AreaChart data={stats.trend_data}>
                                <defs>
                                    <linearGradient id="colorScans" x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                                    </linearGradient>
                                </defs>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                                <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                                <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                                <RechartsTooltip
                                    contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '16px', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.2)' }}
                                    itemStyle={{ color: 'hsl(var(--foreground))', fontWeight: 'bold' }}
                                />
                                <Area type="monotone" dataKey="scans" stroke="#10b981" strokeWidth={3.5} fillOpacity={1} fill="url(#colorScans)" />
                            </AreaChart>
                        </ResponsiveContainer>
                    </div>
                </div>

                {/* Distribution Chart */}
                <div className="glass-card rounded-3xl p-6 border border-border/80 shadow-xl flex flex-col min-h-[420px]">
                    <h3 className="text-lg font-black text-foreground mb-6">Produce Quality Share</h3>
                    <div className="w-full min-h-[320px]">
                        <ResponsiveContainer width="100%" height={320}>
                            <RechartsPieChart>
                                <Pie
                                    data={pieData}
                                    cx="50%"
                                    cy="45%"
                                    innerRadius={75}
                                    outerRadius={105}
                                    paddingAngle={6}
                                    dataKey="value"
                                    stroke="none"
                                >
                                    {pieData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                    ))}
                                </Pie>
                                <RechartsTooltip
                                    contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '16px', boxShadow: '0 10px 25px -5px rgba(0,0,0,0.2)' }}
                                />
                                <Legend verticalAlign="bottom" height={36} iconType="circle" />
                            </RechartsPieChart>
                        </ResponsiveContainer>
                    </div>
                </div>
            </div>

        </div>
    );
}
