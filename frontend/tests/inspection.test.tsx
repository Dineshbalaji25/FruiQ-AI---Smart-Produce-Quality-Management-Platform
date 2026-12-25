// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Scan } from '../src/pages/Scan'
import { KitchenProvider } from '../src/components/kitchen/KitchenProvider'
import { BatchProcess } from '../src/pages/BatchProcess'

const { table, pdfText, save } = vi.hoisted(() => ({
    table: vi.fn(), pdfText: vi.fn(), save: vi.fn(),
}))
vi.mock('jspdf-autotable', () => ({ default: table }))
vi.mock('jspdf', () => ({
    default: class {
        text = pdfText
        save = save
        lastAutoTable = { finalY: 200 }
        internal = { getNumberOfPages: () => 1 }
        setFillColor() {}
        rect() {}
        setTextColor() {}
        setFontSize() {}
        setFont() {}
        setDrawColor() {}
        setLineWidth() {}
        addImage() {}
        setPage() {}
    },
}))

const sample = (label: string, score: number, flagged = false, uncertain = false) => ({
    is_produce: true,
    prediction: { class: label, freshness_score: score, confidence: uncertain ? 0.5 : 0.98, is_uncertain: uncertain },
    safety: { formalin_detected: flagged, safe_for_consumption: label === 'fresh' && !flagged },
    metadata: { prediction_id: 'abc-123', fruit_type: 'apple' },
    shelf_life: { estimated_days: 7, storage_recommendation: 'Store in a cool place.' },
})

beforeEach(() => {
    vi.stubGlobal('Image', class {
        onload?: () => void
        set src(_url: string) { queueMicrotask(() => this.onload?.()) }
    })
    vi.stubGlobal('URL', class extends URL {
        static createObjectURL() { return 'blob:produce' }
    })
})

afterEach(() => {
    cleanup()
    Reflect.deleteProperty(HTMLFormElement.prototype, 'scrollIntoView')
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    vi.clearAllMocks()
})

function upload(response: unknown, label: string, action: string) {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(response)))
    fireEvent.change(screen.getByLabelText(label), {
        target: { files: [new File(['sample'], 'fruit.png', { type: 'image/png' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: action }))
}

const certification = /certified safe|no traces|pass - clear|toxins detected|\bPASS\b|matches .* requirements/i

describe('visual inspection', () => {
    it.each([
        ['rotten', sample('rotten', 20), 'Possible spoilage'],
        ['chemical flag despite a fresh label', sample('fresh', 94, true), 'Possible chemical treatment'],
        ['low confidence', sample('fresh', 95, false, true), 'Inconclusive scan'],
        ['negative safety verdict', { ...sample('fresh', 95), safety: { formalin_detected: false, safe_for_consumption: false } }, 'Needs review'],
        ['fresh', sample('fresh', 95), 'Looks fresh'],
    ] as const)('presents %s consistently on screen and in the PDF', async (_, result, title) => {
        render(<MemoryRouter><Scan /></MemoryRouter>)
        upload(result, 'Upload Image', 'Check freshness')
        const exportButton = await screen.findByRole('button', { name: 'Full PDF Report' })
        expect(document.body.textContent).not.toMatch(certification)
        expect(screen.getByText(title)).toBeTruthy()
        expect(document.body.textContent).toContain('A photo cannot confirm food safety')
        fireEvent.click(exportButton)
        await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
        const pdf = JSON.stringify([table.mock.calls.map(call => call[1]), pdfText.mock.calls])
        expect(pdf).toContain(title)
        expect(pdf).not.toMatch(certification)
        if (title === 'Looks fresh') {
            expect(screen.getByText('Store in a cool place.')).toBeTruthy()
            expect(pdf).toMatch(/7 days/i)
        } else {
            expect(document.body.textContent).not.toMatch(/7\s*days|store in a cool place/i)
            expect(pdf).not.toMatch(/7 days|grade A/i)
            expect(screen.queryByText('Add to My Fridge')).toBeNull()
        }
    })

    it('exports the assessment even when the browser cannot decode the preview image', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {})
        vi.stubGlobal('Image', class {
            onerror?: () => void
            set src(_url: string) { queueMicrotask(() => this.onerror?.()) }
        })
        render(<MemoryRouter><Scan /></MemoryRouter>)
        upload(sample('rotten', 20), 'Upload Image', 'Check freshness')
        fireEvent.click(await screen.findByRole('button', { name: 'Full PDF Report' }))
        await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
        expect(JSON.stringify(table.mock.calls[0][1].body)).toContain('Possible spoilage')
    })

    it('keeps non-produce out of grading and reporting', async () => {
        render(<MemoryRouter><Scan /></MemoryRouter>)
        upload({ is_produce: false, prediction: { detected_object: 'Laptop' } }, 'Upload Image', 'Check freshness')
        await screen.findByText('Detected: Laptop')
        expect(screen.queryByText('Full PDF Report')).toBeNull()
        expect(screen.queryByText('Add to My Fridge')).toBeNull()
    })

    it('offers an editable fridge entry only after a successful scan', async () => {
        const { Fridge } = await import('../src/pages/Fridge')
        const scrollToForm = vi.fn()
        Object.defineProperty(HTMLFormElement.prototype, 'scrollIntoView', {
            value: scrollToForm, configurable: true,
        })
        render(<MemoryRouter initialEntries={['/scan']}>
            <Routes>
                <Route path="/scan" element={<Scan />} />
                <Route path="/fridge" element={<KitchenProvider><Fridge /></KitchenProvider>} />
            </Routes>
        </MemoryRouter>)
        upload(sample('fresh', 95), 'Upload Image', 'Check freshness')
        fireEvent.click(await screen.findByRole('link', { name: 'Add to My Fridge' }))
        expect(scrollToForm).toHaveBeenCalled()
        expect(screen.getByDisplayValue('Apple')).toBeTruthy()
        expect((screen.getByLabelText('Check on') as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(screen.queryAllByRole('listitem')).toHaveLength(0)
        fireEvent.click(screen.getByRole('button', { name: 'Save item' }))
        expect(screen.getByText('Apple')).toBeTruthy()
    })

    it('distinguishes rejected, uncertain, skipped and failed batch items on screen and in the PDF', async () => {
        render(<BatchProcess />)
        upload([
            { filename: 'apple.png', ...sample('fresh', 95) },
            { filename: 'rot.png', ...sample('rotten', 15) },
            { filename: 'uncertain.png', ...sample('fresh', 92, false, true) },
            { filename: 'flag.png', ...sample('fresh', 96, true) },
            { filename: 'other.png', is_produce: false },
            { filename: 'bad.png', error: 'Invalid image' },
        ], 'Files', 'Run Analysis')
        await screen.findByText('rot.png')
        expect(document.body.textContent).not.toMatch(certification)
        expect(screen.getByText('2 samples rejected')).toBeTruthy()
        expect(screen.getByText('1 sample met standard')).toBeTruthy()
        fireEvent.click(screen.getByRole('button', { name: 'Export Batch Report' }))
        const rows = table.mock.calls[1][1].body
        expect(rows.map((row: string[]) => row.at(-1))).toEqual(['A', 'Reject', 'Review', 'Reject', 'N/A', 'N/A'])
        expect(JSON.stringify(rows)).not.toMatch(certification)
        expect(JSON.stringify(rows[4])).toMatch(/skipped/i)
        expect(JSON.stringify(rows[5])).toMatch(/error/i)
    })
})
