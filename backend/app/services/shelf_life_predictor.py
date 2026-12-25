from datetime import datetime, timedelta, timezone

SHELF_LIFE_RULES = {
    'apple': {'fresh': 14, 'moderate': 7, 'rotten': 0},
    'avocado': {'fresh': 5, 'moderate': 2, 'rotten': 0},
    'banana': {'fresh': 5, 'moderate': 2, 'rotten': 0},
    'grape': {'fresh': 7, 'moderate': 3, 'rotten': 0},
    'grapes': {'fresh': 7, 'moderate': 3, 'rotten': 0},
    'mango': {'fresh': 10, 'moderate': 5, 'rotten': 0},
    'orange': {'fresh': 14, 'moderate': 7, 'rotten': 0},
    'pineapple': {'fresh': 6, 'moderate': 3, 'rotten': 0},
    'strawberry': {'fresh': 4, 'moderate': 2, 'rotten': 0},
    'tomato': {'fresh': 7, 'moderate': 3, 'rotten': 0},
    'watermelon': {'fresh': 10, 'moderate': 4, 'rotten': 0},
    'default': {'fresh': 7, 'moderate': 3, 'rotten': 0},
}


def estimate_shelf_life(fruit_type, freshness_score, class_prediction, *, is_uncertain=False):
    """
    Returns estimated days, optimal consumption date, and storage recommendation
    based on fruit type, freshness score, and predicted safety/quality class.
    """
    normalized_fruit = fruit_type.lower().strip() if fruit_type else 'default'
    if normalized_fruit not in SHELF_LIFE_RULES:
        normalized_fruit = 'default'

    rules = SHELF_LIFE_RULES[normalized_fruit]
    normalized_class = (class_prediction or '').lower().strip()

    if normalized_class == 'formalin':
        estimated_days = 0
        recommendation = "Possible chemical treatment (Formalin flag). Do not consume or distribute pending verification."
    elif normalized_class == 'rotten' or freshness_score < 30:
        estimated_days = 0
        recommendation = "Dispose of securely. Do not consume."
    elif is_uncertain or normalized_class != 'fresh':
        estimated_days = None
        recommendation = "Inconclusive scan. Retake the photo in better light."
    elif freshness_score < 40:
        estimated_days = max(1, int(rules['moderate'] * 0.2))
        recommendation = "Consume immediately. Very low freshness detected. Keep refrigerated."
    elif freshness_score < 50:
        estimated_days = max(1, int(rules['moderate'] * 0.5))
        recommendation = "Consume immediately. Very low freshness detected. Keep refrigerated."
    elif freshness_score < 60:
        estimated_days = max(2, int(rules['moderate'] * 0.8))
        recommendation = "Consume soon. Refrigerate at 4°C to prevent rapid spoiling."
    elif freshness_score < 70:
        estimated_days = rules['moderate']
        recommendation = f"Refrigerate at 4°C to maintain quality for up to {estimated_days} days."
    elif freshness_score < 90:
        estimated_days = int((rules['fresh'] + rules['moderate']) / 2)
        recommendation = (
            f"Good quality. Store in a cool, dry place or refrigerate to extend shelf life to {estimated_days} days."
        )
    else:
        estimated_days = rules['fresh']
        recommendation = (
            f"Excellent freshness. Can be stored at room temperature or refrigerated for up to {estimated_days} days."
        )

    optimal_date = None
    if estimated_days:
        optimal_date = (datetime.now(timezone.utc) + timedelta(days=estimated_days)).date().isoformat()

    return {
        "estimated_days": estimated_days,
        "optimal_consumption_date": optimal_date,
        "storage_recommendation": recommendation,
    }
