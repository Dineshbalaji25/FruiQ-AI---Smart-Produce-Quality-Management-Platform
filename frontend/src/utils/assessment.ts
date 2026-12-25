export const photoLimit = 'A photo cannot confirm food safety or rule out chemical treatment.'

interface Inspection {
    prediction: {
        class: string
        freshness_score: number
        confidence: number
        is_uncertain?: boolean
    }
    safety?: {
        formalin_detected: boolean
        safe_for_consumption: boolean | null
    }
    shelf_life?: { estimated_days: number | null }
}

type Thresholds = { A: number; B: number; C: number }

export function assessProduce(result: Inspection, thresholds: Thresholds) {
    const { prediction, safety, shelf_life } = result
    const score = prediction.freshness_score
    const label = prediction.class.toLowerCase()
    const chemicalFlag = label === 'formalin' || safety?.formalin_detected
    const spoilage = label === 'rotten' || score < 30

    if (chemicalFlag || spoilage) {
        return {
            grade: 'Reject', days: null,
            title: chemicalFlag ? 'Possible chemical treatment' : 'Possible spoilage',
            advice: chemicalFlag
                ? 'The model raised a formalin flag. Do not consume or distribute pending verification.'
                : 'The scan suggests spoilage. Do not consume this item.',
        }
    }
    if (prediction.is_uncertain || prediction.confidence < 0.55 || label !== 'fresh') {
        return {
            grade: 'Review', days: null, title: 'Inconclusive scan',
            advice: 'Retake the photo in good light with one item in the centre.',
        }
    }
    if (safety?.formalin_detected !== false || safety.safe_for_consumption === false ||
        !Number.isFinite(score) || score > 100 || !Number.isFinite(prediction.confidence)) {
        return {
            grade: 'Review', days: null, title: 'Needs review',
            advice: 'The scan could not establish a reliable result. Check the item before use.',
        }
    }
    if (score < thresholds.C) {
        return {
            grade: 'Reject', days: null, title: 'Below quality standard',
            advice: 'The freshness score falls below the selected quality standard.',
        }
    }
    const days = shelf_life?.estimated_days
    return {
        grade: score >= thresholds.A ? 'A' : score >= thresholds.B ? 'B' : 'C',
        days: days && days > 0 && Number.isInteger(days) ? days : null,
        title: 'Looks fresh',
        advice: 'Freshness is estimated from visible features. Storage conditions affect how long produce keeps.',
    }
}
