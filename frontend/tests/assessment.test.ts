import { describe, expect, it } from 'vitest'
import { assessProduce } from '../src/utils/assessment'

const standard = { A: 90, B: 75, C: 60 }
const fresh = {
    prediction: { class: 'fresh', freshness_score: 98, confidence: 0.97 },
    safety: { formalin_detected: false, safe_for_consumption: null },
    shelf_life: { estimated_days: 5 },
}

describe('visual quality assessment', () => {
    it.each([[90, 'A'], [75, 'B'], [60, 'C'], [59, 'Reject']] as const)(
        'applies the chosen protocol at a score of %d', (score, grade) => {
            const result = assessProduce({
                ...fresh, prediction: { ...fresh.prediction, freshness_score: score },
            }, standard)
            expect(result.grade).toBe(grade)
            expect(result.days).toBe(grade === 'Reject' ? null : 5)
        },
    )

    it.each(['rotten', 'formalin'])('overrides conflicting scores and legacy safety flags for %s', label => {
        const result = assessProduce({
            ...fresh,
            prediction: { ...fresh.prediction, class: label, is_uncertain: true },
            safety: { formalin_detected: false, safe_for_consumption: true },
        }, standard)
        expect(result.grade).toBe('Reject')
        expect(result.days).toBeNull()
    })

    it('withholds guidance when safety or classification data is missing', () => {
        for (const result of [{ ...fresh, safety: undefined }, { ...fresh, prediction: { ...fresh.prediction, class: 'unknown' } }]) {
            expect(assessProduce(result, standard)).toMatchObject({ grade: 'Review', days: null })
        }
    })

    it.each([0, -1, null, NaN])('does not suggest a date for an invalid estimate of %s days', days => {
        expect(assessProduce({ ...fresh, shelf_life: { estimated_days: days } }, standard).days).toBeNull()
    })
})
