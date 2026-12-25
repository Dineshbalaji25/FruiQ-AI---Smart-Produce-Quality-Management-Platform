import React, { useState, useCallback } from 'react';
import { CheckCircle, AlertTriangle, RefreshCw, Camera as CameraIcon, Image as ImageIcon, FileText, Settings } from 'lucide-react';
import { Button } from '../components/common/Button';
import { motion } from 'framer-motion';
import { Camera } from '../components/upload/Camera';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { assessProduce, photoLimit } from '../utils/assessment';

// ✅ Single source of truth for the API base URL
const API_BASE = import.meta.env.VITE_API_URL || '';

interface BatchResult {
    filename: string;
    is_produce?: boolean;
    message?: string;
    object_detection?: {
        detected_object?: string | null;
        confidence?: number | null;
    };
    prediction?: {
        class: string;
        detected_object?: string;
        confidence: number;
        freshness_score: number;
        grade: string;
        is_uncertain?: boolean;
    };
    safety?: {
        formalin_detected: boolean;
        confidence: number;
        safe_for_consumption: boolean | null;
    };
    shelf_life?: {
        estimated_days: number | null;
        storage_recommendation: string;
    };
    error?: string;
}

const PROTOCOLS = [
    { id: 'standard', name: 'Global Standard', thresholds: { A: 90, B: 75, C: 60 } },
    { id: 'premium', name: 'Premium Export', thresholds: { A: 95, B: 85, C: 75 } },
    { id: 'retail', name: 'Local Retail', thresholds: { A: 85, B: 70, C: 55 } },
];

export function BatchProcess() {
    const [files, setFiles] = useState<File[]>([]);
    const [loading, setLoading] = useState(false);
    const [results, setResults] = useState<BatchResult[] | null>(null);
    const [error, setError] = useState('');
    const [cameraOpen, setCameraOpen] = useState(false);
    const [selectedProtocol, setSelectedProtocol] = useState(PROTOCOLS[0]);
    const [supplier, setSupplier] = useState('');
    const [fruitType, setFruitType] = useState('apple');

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files.length > 0) {
            const selected = Array.from(e.target.files);
            if (selected.length > 50) {
                setError('Maximum 50 images allowed per batch. Please select up to 50 files.');
                setFiles(selected.slice(0, 50));
            } else {
                setFiles(selected);
                setError('');
            }
            setResults(null);
        }
    };

    const runBatchPrediction = useCallback(async (targetFiles: File[]) => {
        if (targetFiles.length === 0) return;
        if (targetFiles.length > 50) {
            setError('Batch cannot exceed 50 images.');
            return;
        }

        setLoading(true);
        setError('');

        const formData = new FormData();
        targetFiles.forEach((file) => formData.append('images', file));
        formData.append('include_shelf_life', 'true');
        formData.append('include_gradcam', 'false');
        formData.append('fruit_type', fruitType);

        try {
            const response = await fetch(`${API_BASE}/api/v1/predict/batch`, {
                method: 'POST',
                body: formData,
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.error || `Batch analysis failed: ${response.status}`);
            }

            setResults(data);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to perform batch analysis.';
            setError(message);
        } finally {
            setLoading(false);
        }
    }, [fruitType]);

    const handleUpload = () => {
        runBatchPrediction(files);
    };

    const handleCameraCapture = useCallback((capturedFile: File) => {
        setFiles(prev => [...prev, capturedFile]);
        setResults(null);
        setError('');
        setCameraOpen(false);
    }, []);

    const rows = results?.map(result => {
        const { prediction } = result;
        const assessment = prediction && !result.error && result.is_produce !== false
            ? assessProduce({ ...result, prediction }, selectedProtocol.thresholds)
            : null;
        return { ...result, assessment };
    }) ?? [];
    const graded = rows.filter(row => row.assessment);
    const assessment = {
        total: graded.length,
        fresh: graded.filter(row => row.assessment?.grade === 'A').length,
        rejected: graded.filter(row => row.assessment?.grade === 'Reject').length,
        review: graded.filter(row => row.assessment?.grade === 'Review').length,
        avgScore: graded.length
            ? Math.round(graded.reduce((sum, row) => sum + (row.prediction?.freshness_score ?? 0), 0) / graded.length)
            : 0,
    };

    const generateBatchPDF = () => {
        if (!results) return;

        const doc = new jsPDF();
        const timestamp = new Date().toLocaleString();

        doc.setFillColor(34, 197, 94);
        doc.rect(0, 0, 210, 40, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(22);
        doc.setFont('helvetica', 'bold');
        doc.text('FruiQ AI - Batch Inspection Summary', 15, 25);

        doc.setFontSize(10);
        doc.setFont('helvetica', 'normal');
        doc.text(`Batch Date: ${timestamp}`, 145, 15);
        doc.text(`Protocol: ${selectedProtocol.name}`, 145, 22);

        doc.setTextColor(50, 50, 50);
        doc.setFontSize(14);
        doc.setFont('helvetica', 'bold');
        doc.text('Batch Performance Overview', 15, 55);

        autoTable(doc, {
            startY: 60,
            head: [['Total Samples', 'Fresh (A)', 'Rejected / Fail', 'Avg. Batch Score']],
            body: [[
                assessment.total,
                assessment.fresh,
                assessment.rejected,
                `${assessment.avgScore}/100`
            ]],
            theme: 'grid',
            headStyles: { fillColor: [34, 197, 94] }
        });

        const docWithTable = doc as unknown as { lastAutoTable: { finalY: number }; internal: { getNumberOfPages: () => number } };
        const lastY = docWithTable.lastAutoTable.finalY || 100;

        doc.setFontSize(10);
        doc.text(photoLimit, 15, lastY + 8);
        doc.text('Detailed Sample Inventory', 15, lastY + 15);

        autoTable(doc, {
            startY: lastY + 20,
            head: [['Sample ID', 'Visual assessment', 'Score', 'Status', 'In-house Grade']],
            body: rows.map(row => [
                row.filename,
                row.assessment?.title ?? (row.error ? 'Error' : 'Not graded'),
                row.assessment ? `${row.prediction?.freshness_score}%` : '-',
                row.assessment?.grade === 'Review' ? 'Review' : row.assessment ? 'Graded' : row.error ? 'Error' : 'Skipped',
                row.assessment?.grade ?? 'N/A',
            ]),
            theme: 'striped',
            headStyles: { fillColor: [50, 50, 50] }
        });

        const pageCount = docWithTable.internal.getNumberOfPages();
        for (let i = 1; i <= pageCount; i++) {
            doc.setPage(i);
            doc.setFontSize(8);
            doc.setTextColor(150, 150, 150);
            doc.text(`Supplier: ${supplier || 'Unknown'} | Batch ID: ${timestamp.replace(/[/, :]/g, '')}`, 15, 285);
            doc.text(`Page ${i} of ${pageCount}`, 180, 285);
        }

        doc.save(`FruiQ_Batch_Report_${Date.now()}.pdf`);
    };

    return (
        <div className="wrap content-page batch-page space-y-6">
            <div className="page-heading">
                <div><h1>Batch Process</h1><p>Check up to 50 fruit photos together and export the results.</p></div>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={generateBatchPDF}>
                        <FileText className="w-4 h-4 mr-2" />
                        Export Batch Report
                    </Button>
                </div>
            </div>

            <details className="scan-options surface p-5 rounded-2xl">
                <summary className="mb-1"><CheckCircle className="w-5 h-5 text-primary" />Photo guidelines</summary>
                <div className="grid md:grid-cols-2 gap-x-12 gap-y-6">
                    <div className="space-y-4 text-sm">
                        <div className="flex items-start gap-3">
                            <ImageIcon className="w-5 h-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                            <div>
                                <p className="font-semibold text-foreground">Supported File Formats</p>
                                <p className="text-muted-foreground mt-1">Upload images exclusively in .JPG, .PNG, or .WEBP format. Max 10MB per image.</p>
                            </div>
                        </div>
                        <div className="flex items-start gap-3">
                            <FileText className="w-5 h-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                            <div>
                                <p className="font-semibold text-foreground">File Volume Limits</p>
                                <p className="text-muted-foreground mt-1">You can upload up to 50 images simultaneously in a single batch request.</p>
                            </div>
                        </div>
                    </div>
                    <div className="space-y-4 text-sm">
                        <div className="flex items-start gap-3">
                            <CameraIcon className="w-5 h-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                            <div>
                                <p className="font-semibold text-foreground">Image Clarity Requirement</p>
                                <p className="text-muted-foreground mt-1">Ensure fruits are photographed in well-lit environments. Subjects must be centered and non-blurring. Heavy background noise reduces model accuracy.</p>
                            </div>
                        </div>
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="w-5 h-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                            <div>
                                <p className="font-semibold text-foreground">Single Item Preference</p>
                                <p className="text-muted-foreground mt-1">Center one fruit in each photo.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </details>

            <div className="grid md:grid-cols-3 gap-6 items-start">
                <div className="md:col-span-1 space-y-6">
                    <div className="bg-card border rounded-xl p-6 space-y-4">
                        <h3 className="font-bold flex items-center gap-2">
                            <Settings className="w-4 h-4" />
                            Batch Settings
                        </h3>

                        <div className="space-y-4">
                            <div>
                                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-2">Quality Standard</label>
                                <select
                                    className="w-full bg-muted border-none rounded-lg px-3 py-2 text-sm"
                                    value={selectedProtocol.id}
                                    onChange={(e) => setSelectedProtocol(PROTOCOLS.find(p => p.id === e.target.value) || PROTOCOLS[0])}
                                >
                                    {PROTOCOLS.map(p => (
                                        <option key={p.id} value={p.id}>{p.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-2">Fruit Variety</label>
                                <select
                                    className="w-full bg-muted border-none rounded-lg px-3 py-2 text-sm capitalize"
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
                                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider block mb-2">Supplier / Source</label>
                                <input
                                    type="text"
                                    className="w-full bg-muted border-none rounded-lg px-3 py-2 text-sm"
                                    placeholder="Enter origin..."
                                    value={supplier}
                                    onChange={(e) => setSupplier(e.target.value)}
                                />
                            </div>
                        </div>
                    </div>

                    <div className="bg-card border rounded-xl p-6 space-y-4">
                        <h3 className="font-semibold text-sm">Upload Queue</h3>
                        <div className="flex gap-2">
                            <Button className="flex-1" variant="secondary" size="sm" onClick={() => setCameraOpen(true)}>
                                <CameraIcon className="w-4 h-4 mr-2" />
                                Snap
                            </Button>
                            <label className="flex-1 bg-muted border border-transparent hover:border-primary/50 text-foreground flex items-center justify-center rounded-md cursor-pointer transition-colors text-xs font-medium h-9">
                                <ImageIcon className="w-4 h-4 mr-2" />
                                Files
                                <input type="file" className="hidden" accept="image/*" multiple onChange={handleFileChange} />
                            </label>
                        </div>

                        <div className="border-2 border-dashed border-border rounded-xl p-6 bg-muted/30 flex flex-col items-center justify-center min-h-[120px]">
                            <span className="text-3xl font-black text-primary">{files.length}</span>
                            <p className="text-xs text-muted-foreground uppercase font-bold tracking-widest mt-1">Images in Queue</p>
                        </div>

                        <Button className="w-full" disabled={files.length === 0 || loading} onClick={handleUpload}>
                            {loading ? <RefreshCw className="w-4 h-4 animate-spin mr-2" /> : null}
                            {loading ? 'Processing...' : 'Run Analysis'}
                        </Button>
                        {error && <p className="text-xs text-destructive text-center">{error}</p>}
                    </div>
                </div>

                <div className="md:col-span-2 space-y-6">
                    {!results && !loading ? (
                        <div className="bg-muted/10 border-2 border-dashed rounded-xl p-20 text-center opacity-50">
                            <FileText className="w-12 h-12 mx-auto mb-4 opacity-20" />
                            <p className="text-lg font-medium">Batch Report Generator</p>
                            <p className="text-sm">Configure settings and upload images to see multi-sample analytics.</p>
                        </div>
                    ) : loading ? (
                        <div className="bg-card border rounded-xl p-20 text-center flex flex-col items-center gap-4">
                            <RefreshCw className="w-12 h-12 animate-spin text-primary" />
                            <p className="text-xl font-bold animate-pulse">Running Batch AI Analysis</p>
                        </div>
                    ) : (
                        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6">
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                                <div className="bg-card border rounded-xl p-4 text-center">
                                    <p className="text-xs text-muted-foreground uppercase font-bold">Total</p>
                                    <p className="text-2xl font-black">{assessment?.total}</p>
                                </div>
                                <div className="bg-card border rounded-xl p-4 text-center">
                                    <p className="text-xs text-primary uppercase font-bold">Fresh (Grade A)</p>
                                    <p className="text-2xl font-black text-primary">{assessment?.fresh}</p>
                                </div>
                                <div className="bg-card border rounded-xl p-4 text-center">
                                    <p className="text-xs text-destructive uppercase font-bold">Rejected</p>
                                    <p className="text-2xl font-black text-destructive">{assessment?.rejected}</p>
                                </div>
                                <div className="bg-primary/10 border border-primary/20 rounded-xl p-4 text-center">
                                    <p className="text-xs text-primary uppercase font-bold">Avg. Score</p>
                                    <p className="text-2xl font-black text-primary">{assessment?.avgScore}/100</p>
                                </div>
                            </div>

                            {/* Protocol Comparison Table (Clarifresh Style) */}
                            <div className="bg-card border rounded-xl overflow-hidden shadow-sm">
                                <div className="bg-muted px-4 py-2 border-b text-xs font-bold text-muted-foreground uppercase tracking-widest">
                                    Standard Applied: {selectedProtocol.name}
                                </div>
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-muted/50 text-muted-foreground uppercase font-bold text-xs">
                                        <tr>
                                            <th className="px-4 py-2">Metric Parameter</th>
                                            <th className="px-4 py-2">Standard Required</th>
                                            <th className="px-4 py-2 text-right">Batch Compliance</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        <tr>
                                            <td className="px-4 py-3 font-medium">Class A Threshold</td>
                                            <td className="px-4 py-3">≥ {selectedProtocol.thresholds.A}%</td>
                                            <td className="px-4 py-3 text-right font-bold text-primary">
                                                {assessment.fresh} {assessment.fresh === 1 ? 'sample' : 'samples'} met standard
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="px-4 py-3 font-medium">Rejections</td>
                                            <td className="px-4 py-3">&lt; {selectedProtocol.thresholds.C}% or warning</td>
                                            <td className={`px-4 py-3 text-right font-bold ${assessment?.rejected && assessment.rejected > 0 ? 'text-destructive' : 'text-primary'}`}>
                                                {assessment.rejected} {assessment.rejected === 1 ? 'sample' : 'samples'} rejected
                                            </td>
                                        </tr>
                                        <tr>
                                            <td className="px-4 py-3 font-medium">Needs review</td>
                                            <td className="px-4 py-3">Inconclusive</td>
                                            <td className="px-4 py-3 text-right font-bold">{assessment.review}</td>
                                        </tr>
                                    </tbody>
                                </table>
                                <p className="px-4 py-3 border-t text-xs text-muted-foreground">{photoLimit}</p>
                            </div>

                            <div className="bg-card border rounded-xl overflow-hidden">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-muted text-muted-foreground uppercase font-bold text-xs">
                                        <tr>
                                            <th className="px-4 py-3">File ID</th>
                                            <th className="px-4 py-3">Result</th>
                                            <th className="px-4 py-3 text-center">Score</th>
                                            <th className="px-4 py-3 text-right">Draft Grade</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y">
                                        {rows.map((res, i) => (
                                            <tr key={i}>
                                                <td className="px-4 py-3 font-mono truncate max-w-[150px]">{res.filename}</td>
                                                {res.error || (!res.assessment && res.is_produce !== false) ? (
                                                    <>
                                                        <td className="px-4 py-3">
                                                            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-destructive/10 text-destructive">
                                                                Error
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3 text-center text-muted-foreground">-</td>
                                                        <td className="px-4 py-3 text-right text-destructive text-[11px]">{res.error}</td>
                                                    </>
                                                ) : res.is_produce === false ? (
                                                    <>
                                                        <td className="px-4 py-3">
                                                            <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400">
                                                                Not Produce ({res.object_detection?.detected_object || 'Object'})
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3 text-center text-muted-foreground">-</td>
                                                        <td className="px-4 py-3 text-right font-bold text-amber-600 dark:text-amber-400">N/A</td>
                                                    </>
                                                ) : (
                                                    <>
                                                        <td className="px-4 py-3">
                                                            <span className={`text-xs font-bold ${res.assessment?.grade === 'Reject' ? 'text-destructive' :
                                                                res.assessment?.grade === 'Review' ? 'text-amber-600' : 'text-primary'}`}>
                                                                {res.assessment?.title}
                                                            </span>
                                                        </td>
                                                        <td className="px-4 py-3 text-center font-bold">
                                                            {res.prediction?.freshness_score}%
                                                        </td>
                                                        <td className="px-4 py-3 text-right font-black">
                                                            {res.assessment?.grade}
                                                        </td>
                                                    </>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </motion.div>
                    )}
                </div>
            </div>

            {cameraOpen && (
                <Camera onCapture={handleCameraCapture} onClose={() => setCameraOpen(false)} />
            )}
        </div>
    );
}
