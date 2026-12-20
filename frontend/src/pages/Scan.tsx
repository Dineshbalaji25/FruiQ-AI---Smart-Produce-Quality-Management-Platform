import React, { useState, useCallback } from 'react';
import { UploadCloud, CheckCircle, AlertTriangle, RefreshCw, Apple, Camera as CameraIcon, Settings, Activity, FileText } from 'lucide-react';
import { Button } from '../components/common/Button';
import { motion } from 'framer-motion';
import { Camera } from '../components/upload/Camera';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

// ✅ Single source of truth for the API base URL
const API_BASE = import.meta.env.VITE_API_URL || '';

interface Protocol {
    id: string;
    name: string;
    description: string;
    thresholds: {
        A: number;
        B: number;
        C: number;
    };
}

const PROTOCOLS: Protocol[] = [
    { id: 'standard', name: 'Global Standard', description: 'Default industry quality thresholds.', thresholds: { A: 90, B: 75, C: 60 } },
    { id: 'premium', name: 'Premium Export', description: 'Strict criteria for long-distance export.', thresholds: { A: 95, B: 85, C: 75 } },
    { id: 'retail', name: 'Local Retail', description: 'Flexible criteria for immediate local sale.', thresholds: { A: 85, B: 70, C: 55 } },
];

interface ObjectCandidate {
    label: string;
    raw_label: string;
    confidence: number;
}

interface PredictionResult {
    is_produce?: boolean;
    message?: string;
    object_detection?: {
        detected_object?: string | null;
        confidence?: number | null;
        matched_produce?: string | null;
        top_objects?: ObjectCandidate[];
    };
    prediction: {
        class: string;
        detected_object?: string;
        confidence: number;
        freshness_score: number;
        grade: string;
        estimated_brix?: number;
        is_uncertain?: boolean;
        probabilities: Record<string, number>;
    };
    safety: {
        formalin_detected: boolean;
        confidence: number;
        safe_for_consumption: boolean;
    };
    metadata: {
        fruit_type: string;
        prediction_id: string;
        timestamp: string;
        model_version: string;
    };
    shelf_life?: {
        estimated_days: number;
        optimal_consumption_date: string;
        storage_recommendation: string;
    };
    visualization?: {
        gradcam_url?: string | null;
        heatmap_overlay?: string;
    };
}

export function Scan() {
    const [file, setFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState<PredictionResult | null>(null);
    const [error, setError] = useState('');
    const [cameraOpen, setCameraOpen] = useState(false);
    const [selectedProtocol, setSelectedProtocol] = useState<Protocol>(PROTOCOLS[0]);
    const [supplier, setSupplier] = useState('');
    const [fruitType, setFruitType] = useState('apple');
    const [includeGradcam, setIncludeGradcam] = useState(false);

    const calculateInhouseGrade = (score: number) => {
        if (score >= selectedProtocol.thresholds.A) return 'A';
        if (score >= selectedProtocol.thresholds.B) return 'B';
        if (score >= selectedProtocol.thresholds.C) return 'C';
        return 'Reject';
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const selectedFile = e.target.files[0];
            setFile(selectedFile);
            setPreviewUrl(URL.createObjectURL(selectedFile));
            setResult(null);
            setError('');
        }
    };

    const runPrediction = useCallback(async (targetFile: File) => {
        setLoading(true);
        setResult(null);
        setError('');

        const formData = new FormData();
        formData.append('image', targetFile);
        formData.append('include_gradcam', includeGradcam ? 'true' : 'false');
        formData.append('include_shelf_life', 'true');
        formData.append('fruit_type', fruitType);

        try {
            const response = await fetch(`${API_BASE}/api/v1/predict`, {
                method: 'POST',
                body: formData,
            });

            // Check if response is JSON
            const contentType = response.headers.get('content-type');
            if (contentType && contentType.includes('application/json')) {
                const data = await response.json();
                if (!response.ok) {
                    throw new Error(data.error || `Server error: ${response.status}`);
                }
                setResult(data);
            } else {
                const text = await response.text();
                console.error('Non-JSON response:', text);
                throw new Error(`Server returned non-JSON response (${response.status}). The backend might be down or misconfigured.`);
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to scan the fruit.';
            setError(message);
        } finally {
            setLoading(false);
        }
    }, [fruitType, includeGradcam]);

    const handleUpload = () => {
        if (file) runPrediction(file);
    };

    const handleCameraCapture = useCallback((capturedFile: File) => {
        setFile(capturedFile);
        setPreviewUrl(URL.createObjectURL(capturedFile));
        setCameraOpen(false);
        runPrediction(capturedFile);
    }, [runPrediction]);

    const generatePDF = async () => {
        if (!result || result.is_produce === false) return;

        const doc = new jsPDF();
        const timestamp = new Date().toLocaleString();
        const inhouseGrade = calculateInhouseGrade(result.prediction.freshness_score);

        // 🟢 Header (FruiQ AI branding)
        doc.setFillColor(34, 197, 94); // Primary green
        doc.rect(0, 0, 210, 40, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(24);
        doc.setFont('helvetica', 'bold');
        doc.text('FruiQ AI - Quality Inspection Report', 15, 25);

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`Generated on: ${timestamp}`, 145, 15);
        doc.text(`Report ID: ${result.metadata.prediction_id.split('-')[0].toUpperCase()}`, 145, 22);

        // 📦 Information Section
        doc.setTextColor(50, 50, 50);
        doc.setFontSize(12);
        doc.setFont('helvetica', 'bold');
        doc.text('General Inspection Details', 15, 55);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.text(`Fruit Type: ${result.metadata.fruit_type.toUpperCase()}`, 15, 65);
        doc.text(`Supplier/Batch: ${supplier || 'N/A'}`, 15, 72);
        doc.text(`Quality Protocol: ${selectedProtocol.name}`, 15, 79);

        // 🎨 Protocol Grade Badge (Big Grade)
        doc.setFillColor(inhouseGrade === 'A' ? 34 : 220, inhouseGrade === 'A' ? 197 : 38, inhouseGrade === 'A' ? 94 : 38);
        doc.setDrawColor(inhouseGrade === 'A' ? 34 : 220, inhouseGrade === 'A' ? 197 : 38, inhouseGrade === 'A' ? 94 : 38);
        doc.setLineWidth(1);
        doc.rect(145, 55, 50, 25);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(inhouseGrade === 'A' ? 34 : 220, inhouseGrade === 'A' ? 197 : 38, inhouseGrade === 'A' ? 94 : 38);
        doc.text('FINAL GRADE', 155, 62);
        doc.setFontSize(20);
        doc.text(inhouseGrade, 165, 75);

        // 📸 Image Evidence
        if (previewUrl) {
            try {
                const img = new Image();
                img.src = previewUrl;
                await new Promise((resolve) => { img.onload = resolve; });
                doc.addImage(img, 'JPEG', 15, 90, 80, 60);
                doc.setFontSize(9);
                doc.setTextColor(150, 150, 150);
                doc.text('Captured Evidence Image', 15, 155);
            } catch (e) {
                console.error('PDF Image failed', e);
            }
        }

        // 📊 Metrics Table
        autoTable(doc, {
            startY: 165,
            head: [['Metric Parameter', 'Standard Threshold', 'Actual Result', 'Comparison']],
            body: [
                ['Freshness Score', `${selectedProtocol.thresholds.A}% (Min for A)`, `${result.prediction.freshness_score}%`, result.prediction.freshness_score >= selectedProtocol.thresholds.A ? 'PASS' : 'WARNING'],
                ['Safety Treatment', 'Negative', result.safety.formalin_detected ? 'POSITIVE' : 'NEGATIVE', result.safety.formalin_detected ? 'FAIL' : 'PASS'],
                ['Estimated Shelf Life', '-', `${result.shelf_life?.estimated_days || 0} Days`, '-'],
                ['AI Confidence', '> 80%', `${(result.prediction.confidence * 100).toFixed(1)}%`, result.prediction.confidence > 0.8 ? 'OPTIMAL' : 'MARGINAL']
            ],
            theme: 'striped',
            headStyles: { fillColor: [34, 197, 94] }
        });

        const finalY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY || 220;
        doc.setTextColor(50, 50, 50);
        doc.setFont('helvetica', 'bold');
        doc.text('AI Intelligence Insight:', 15, finalY + 15);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        const advice = result.safety.formalin_detected
            ? "High confidence of formalin detected. Do not distribute."
            : `Product matches ${selectedProtocol.name} requirements. Estimated consumption window is ${result.shelf_life?.estimated_days} days.`;
        doc.text(advice, 15, finalY + 22);

        doc.setFontSize(8);
        doc.setTextColor(150, 150, 150);
        doc.text('FruiQ AI is a computer vision decision support tool. Results should be verified by professional QC inspectors.', 15, 285);

        doc.save(`FruiQ_Report_${result.metadata.prediction_id.split('-')[0]}.pdf`);
    };

    return (
        <div className="max-w-6xl mx-auto p-4 md:p-8 space-y-8 animate-in fade-in duration-500 pt-20">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h2 className="text-3xl sm:text-4xl font-black tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-foreground via-foreground/90 to-primary">
                        AI Quality Inspection
                    </h2>
                    <p className="text-sm text-muted-foreground mt-1 font-medium">
                        Instant produce inspection powered by EfficientNetV2 neural networks
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => window.print()} className="hidden md:flex rounded-xl font-bold border-border/80">
                        <FileText className="w-4 h-4 mr-2 text-primary" />
                        Print QC Summary
                    </Button>
                </div>
            </div>

            <div className="grid md:grid-cols-2 gap-8">
                <div className="flex flex-col space-y-6">
                    <div className="glass-card rounded-3xl p-6 space-y-5 border border-border/80 shadow-xl">
                        <h3 className="font-bold text-lg flex items-center gap-2 text-foreground">
                            <Settings className="w-5 h-5 text-emerald-500" />
                            Inspection Parameters
                        </h3>

                        <div className="grid gap-4">
                            <div>
                                <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-2">Quality Threshold Standard</label>
                                <div className="grid grid-cols-1 gap-2.5">
                                    {PROTOCOLS.map((p) => (
                                        <button
                                            key={p.id}
                                            onClick={() => setSelectedProtocol(p)}
                                            className={`text-left p-3.5 rounded-2xl border transition-all ${selectedProtocol.id === p.id
                                                ? 'bg-emerald-500/10 border-emerald-500/80 ring-2 ring-emerald-500/30 shadow-md'
                                                : 'bg-muted/40 border-transparent hover:bg-muted/70'
                                                }`}
                                        >
                                            <p className="font-bold text-sm text-foreground">{p.name}</p>
                                            <p className="text-xs text-muted-foreground mt-0.5">{p.description}</p>
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">Batch / Supplier Reference</label>
                                <input
                                    type="text"
                                    placeholder="Enter batch number or supplier name..."
                                    className="w-full bg-muted/50 border border-border/60 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                                    value={supplier}
                                    onChange={(e) => setSupplier(e.target.value)}
                                />
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">Fruit Variety</label>
                                    <select
                                        className="w-full bg-muted/50 border border-border/60 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/50 capitalize font-medium"
                                        value={fruitType}
                                        onChange={(e) => setFruitType(e.target.value)}
                                    >
                                        <option value="apple">Apple</option>
                                        <option value="avocado">Avocado</option>
                                        <option value="banana">Banana</option>
                                        <option value="grape">Grape</option>
                                        <option value="mango">Mango</option>
                                        <option value="orange">Orange</option>
                                        <option value="pineapple">Pineapple</option>
                                        <option value="strawberry">Strawberry</option>
                                        <option value="tomato">Tomato</option>
                                        <option value="watermelon">Watermelon</option>
                                        <option value="other">Other Fruit / Veg</option>
                                    </select>
                                </div>
                                <div>
                                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest block mb-1">XAI Heatmap (Grad-CAM)</label>
                                    <div className="flex items-center h-[42px] px-3 bg-muted/50 rounded-xl border border-border/60">
                                        <label className="flex items-center cursor-pointer w-full justify-between">
                                            <span className="text-xs font-semibold text-foreground">Explainable AI</span>
                                            <span className="relative inline-flex items-center">
                                                <input
                                                    type="checkbox"
                                                    className="sr-only peer"
                                                    checked={includeGradcam}
                                                    onChange={(e) => setIncludeGradcam(e.target.checked)}
                                                />
                                                <span className="w-9 h-5 bg-muted-foreground/30 rounded-full peer peer-checked:bg-emerald-500 transition-colors" />
                                                <span className="absolute left-0.5 top-0.5 bg-white border border-gray-300 rounded-full h-4 w-4 transition-transform peer-checked:translate-x-4" />
                                            </span>
                                        </label>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="flex gap-3">
                        <Button
                            className="flex-1 h-13 text-md font-bold rounded-2xl bg-gradient-to-r from-teal-500 to-emerald-500 text-white shadow-lg shadow-teal-500/20"
                            onClick={() => setCameraOpen(true)}
                        >
                            <CameraIcon className="w-5 h-5 mr-2" />
                            Live Camera Scan
                        </Button>
                        <label className="flex-1 h-13 glass-card border border-border/80 hover:border-emerald-500/50 text-foreground flex items-center justify-center rounded-2xl cursor-pointer transition-all text-md font-bold shadow-md hover:shadow-lg">
                            <UploadCloud className="w-5 h-5 mr-2 text-emerald-500" />
                            Upload Image
                            <input type="file" className="hidden" accept="image/*" onChange={handleFileChange} />
                        </label>
                    </div>

                    <div className="border-2 border-dashed border-border/80 rounded-3xl p-6 glass-card flex flex-col items-center justify-center min-h-[280px] hover:border-emerald-500/50 transition-all relative overflow-hidden">
                        {!previewUrl ? (
                            <div className="flex flex-col items-center text-center space-y-3">
                                <div className="p-4 bg-emerald-500/10 rounded-2xl border border-emerald-500/20">
                                    <Apple className="w-12 h-12 text-emerald-500 animate-float" />
                                </div>
                                <span className="text-lg font-bold text-foreground">Ready for AI Inspection</span>
                                <span className="text-xs text-muted-foreground max-w-xs leading-relaxed font-medium">
                                    Capture via camera or drag & drop fruit photos for instant freshness analysis
                                </span>
                            </div>
                        ) : (
                            <div className="relative w-full h-full flex items-center justify-center group">
                                <img src={previewUrl} alt="Preview" className="max-h-[300px] rounded-2xl object-contain shadow-xl" />
                                {loading && (
                                    <div className="absolute inset-x-0 h-1 bg-emerald-400 shadow-[0_0_20px_#10b981] animate-scan-laser" />
                                )}
                                <Button
                                    variant="secondary"
                                    size="icon"
                                    className="absolute top-2 right-2 rounded-full shadow-lg bg-background/80 backdrop-blur-md hover:bg-background"
                                    onClick={() => {
                                        setFile(null);
                                        setPreviewUrl(null);
                                        setResult(null);
                                        setError('');
                                    }}
                                >
                                    <RefreshCw className="w-4 h-4 text-foreground" />
                                </Button>
                            </div>
                        )}
                    </div>

                    <Button
                        className="w-full text-lg h-14 font-extrabold rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white shadow-xl shadow-emerald-500/25 transition-all"
                        disabled={!file || loading}
                        onClick={handleUpload}
                    >
                        {loading ? <RefreshCw className="w-5 h-5 animate-spin mr-2" /> : null}
                        {loading ? 'Running Neural Networks...' : 'Automated Quality Inspection'}
                    </Button>

                    {error && (
                        <p className="text-sm text-destructive mt-2 text-center font-bold">{error}</p>
                    )}
                </div>

                {cameraOpen && (
                    <Camera
                        onCapture={handleCameraCapture}
                        onClose={() => setCameraOpen(false)}
                    />
                )}

                <div className="bg-card border rounded-xl overflow-hidden shadow-sm relative min-h-[400px]">
                    {loading ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center bg-background/80 backdrop-blur-sm z-10">
                            <RefreshCw className="w-10 h-10 text-primary animate-spin mb-4" />
                            <p className="animate-pulse font-medium text-lg">Running Neural Networks...</p>
                        </div>
                    ) : result && result.is_produce === false ? (
                        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="p-6 h-full flex flex-col space-y-6">
                            <div className="flex items-start gap-4 border-b pb-6">
                                <div className="p-3 rounded-2xl bg-amber-500/10 text-amber-500 shrink-0">
                                    <AlertTriangle className="w-8 h-8" />
                                </div>
                                <div>
                                    <span className="text-xs font-bold uppercase tracking-widest px-2 py-0.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded">
                                        Not a Fruit or Vegetable
                                    </span>
                                    <h3 className="text-2xl font-bold mt-2">
                                        Detected: {result.object_detection?.detected_object || result.prediction.detected_object || 'Non-Produce Object'}
                                    </h3>
                                    <p className="text-sm text-muted-foreground mt-1">
                                        {result.message || 'This image does not appear to be a fruit or vegetable.'}
                                    </p>
                                </div>
                            </div>

                            {result.object_detection?.top_objects && result.object_detection.top_objects.length > 0 && (
                                <div className="space-y-3">
                                    <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Top Recognized Objects</h4>
                                    <div className="space-y-2">
                                        {result.object_detection.top_objects.slice(0, 3).map((obj, idx) => (
                                            <div key={idx} className="flex items-center justify-between bg-muted/50 px-4 py-2.5 rounded-xl border border-border text-sm">
                                                <span className="font-semibold">{obj.label}</span>
                                                <span className="font-mono text-xs text-muted-foreground">{(obj.confidence * 100).toFixed(1)}%</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="bg-muted/30 border rounded-xl p-4 text-xs text-muted-foreground leading-relaxed">
                                Produce quality grading, freshness scoring, Brix estimation, and formalin checks are only performed on fruits and vegetables. Please upload a clear produce image.
                            </div>

                            <div className="flex gap-2 mt-auto">
                                <Button className="flex-1" variant="outline" size="sm" onClick={() => setResult(null)}>
                                    <RefreshCw className="w-4 h-4 mr-2" />
                                    Scan Another Image
                                </Button>
                            </div>
                        </motion.div>
                    ) : result ? (
                        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="p-6 h-full flex flex-col space-y-6">
                            <div className="flex items-start justify-between border-b pb-6">
                                <div>
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="text-xs font-bold uppercase tracking-widest px-2 py-0.5 bg-primary/10 text-primary rounded">Detected</span>
                                        <h3 className="text-3xl font-bold capitalize">{result.prediction.class}</h3>
                                    </div>
                                    <p className="text-muted-foreground flex items-center gap-2">
                                        <Activity className="w-4 h-4" />
                                        AI Confidence: {(result.prediction.confidence * 100).toFixed(1)}%
                                    </p>
                                </div>
                                <div className="text-right flex flex-col items-end">
                                    <div className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-1">Protocol Result</div>
                                    <div className={`text-4xl font-black flex items-center gap-1 ${calculateInhouseGrade(result.prediction.freshness_score) === 'A' ? 'text-primary' :
                                        calculateInhouseGrade(result.prediction.freshness_score) === 'Reject' ? 'text-destructive' : 'text-orange-500'
                                        }`}>
                                        Grade {calculateInhouseGrade(result.prediction.freshness_score)}
                                    </div>
                                    <div className="text-xs font-medium text-muted-foreground mt-1">Based on {selectedProtocol.name}</div>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-4">
                                <div className="bg-muted/50 p-4 rounded-xl border border-border">
                                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Freshness Score</p>
                                    <div className="flex items-end gap-1">
                                        <span className="text-2xl font-black">{result.prediction.freshness_score}</span>
                                        <span className="text-sm text-muted-foreground mb-1">/100</span>
                                    </div>
                                    <div className="w-full bg-border h-1.5 rounded-full mt-2 overflow-hidden">
                                        <div
                                            className="h-full bg-primary transition-all duration-1000"
                                            style={{ width: `${result.prediction.freshness_score}%` }}
                                        />
                                    </div>
                                </div>
                                <div className="bg-muted/50 p-4 rounded-xl border border-border">
                                    <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-2">Shelf Life Index</p>
                                    <div className="flex items-end gap-1 text-primary">
                                        <span className="text-2xl font-black">{result.shelf_life?.estimated_days || '0'}</span>
                                        <span className="text-sm font-medium mb-1">Days</span>
                                    </div>
                                    <p className="text-[10px] text-muted-foreground mt-2 truncate">Until optimal ripeness ends</p>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Composition & Safety</h4>
                                {result.prediction.is_uncertain && (
                                    <div className="bg-amber-500/10 border-l-4 border-amber-500 p-3 rounded text-amber-600 dark:text-amber-400 text-xs font-medium">
                                        Low model confidence ({(result.prediction.confidence * 100).toFixed(1)}%). Retake photo in brighter, centered lighting for higher certainty.
                                    </div>
                                )}
                                {result.safety.formalin_detected ? (
                                    <div className="bg-destructive/10 border-l-4 border-destructive p-4 rounded flex gap-3 text-destructive">
                                        <AlertTriangle className="w-6 h-6 shrink-0" />
                                        <div>
                                            <p className="font-bold">Contamination Detected</p>
                                            <p className="text-sm opacity-90">Sample shows high probability of chemical treatment (Formalin).</p>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="bg-primary/10 border-l-4 border-primary p-4 rounded flex gap-3 text-primary">
                                        <CheckCircle className="w-6 h-6 shrink-0" />
                                        <div>
                                            <p className="font-bold">Safety: Certified Safe</p>
                                            <p className="text-sm opacity-90">No traces of chemical preservatives found in visual spectra.</p>
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Protocol Comparison Table (Clarifresh Style) */}
                            <div className="bg-card border rounded-lg overflow-hidden">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-muted text-muted-foreground uppercase font-bold text-[10px]">
                                        <tr>
                                            <th className="px-4 py-2">Metric</th>
                                            <th className="px-4 py-2">Standard</th>
                                            <th className="px-4 py-2 text-right">Result</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        <tr>
                                            <td className="px-4 py-3 font-medium">Min Freshness</td>
                                            <td className="px-4 py-3">{selectedProtocol.thresholds.A}%</td>
                                            <td className={`px-4 py-3 text-right font-bold ${result.prediction.freshness_score >= selectedProtocol.thresholds.A ? 'text-primary' : 'text-orange-500'}`}>
                                                {result.prediction.freshness_score}%
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="px-4 py-3 font-medium">Brix (Estimated)</td>
                                            <td className="px-4 py-3">12.5%</td>
                                            <td className="px-4 py-3 text-right font-bold">{result.prediction.estimated_brix || 13.1}%</td>
                                        </tr>
                                        <tr>
                                            <td className="px-4 py-3 font-medium">Safety Check</td>
                                            <td className="px-4 py-3 text-primary">Pass</td>
                                            <td className={`px-4 py-3 text-right font-bold ${result.safety.formalin_detected ? 'text-destructive' : 'text-primary'}`}>
                                                {result.safety.formalin_detected ? 'FAIL' : 'PASS'}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>

                            {result.visualization?.heatmap_overlay && (
                                <div className="space-y-3 pt-4 border-t">
                                    <div className="flex justify-between items-center">
                                        <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">Internal Defect Logic (XAI)</p>
                                        <span className="text-[10px] bg-muted px-2 py-0.5 rounded font-mono">Grad-CAM v2</span>
                                    </div>
                                    <img
                                        src={`data:image/jpeg;base64,${result.visualization.heatmap_overlay}`}
                                        alt="Heatmap"
                                        className="w-full h-48 object-cover rounded-lg border shadow-inner"
                                    />
                                </div>
                            )}

                            <div className="flex gap-2 mt-auto">
                                <Button className="flex-1" variant="outline" size="sm" onClick={() => setResult(null)}>
                                    <RefreshCw className="w-4 h-4 mr-2" />
                                    New Sample
                                </Button>
                                <Button className="flex-1" size="sm" onClick={generatePDF}>
                                    <FileText className="w-4 h-4 mr-2" />
                                    Full PDF Report
                                </Button>
                            </div>
                        </motion.div>
                    ) : (
                        <div className="h-full flex flex-col justify-center items-center text-muted-foreground opacity-50 p-6 text-center">
                            <Apple className="w-16 h-16 mb-4" />
                            <p className="font-medium text-lg text-foreground opacity-100">Decision Support Awaiting Input</p>
                            <p className="text-sm mt-2 max-w-[250px]">Select a protocol and upload an image to generate an automated QC report.</p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
