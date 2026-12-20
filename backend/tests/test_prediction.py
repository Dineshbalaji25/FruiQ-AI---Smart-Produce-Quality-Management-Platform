import os
import sys
from app.services.freshness_scorer import calculate_freshness_score, determine_grade
from app.services.object_gate import classify_imagenet_predictions
from app.services.shelf_life_predictor import estimate_shelf_life

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "scripts")))
from data_preprocessing import compute_class_weights, normalize_condition, stratified_split


def test_freshness_scoring():
    predictions = {'fresh': 0.9, 'rotten': 0.1, 'formalin': 0.0}
    score = calculate_freshness_score(predictions)
    assert score == 90
    assert determine_grade(score) == 'A'

    bad_predictions = {'fresh': 0.1, 'rotten': 0.5, 'formalin': 0.4}
    score2 = calculate_freshness_score(bad_predictions)
    assert score2 == 2
    assert determine_grade(score2) == 'Reject'


def test_shelf_life_formalin_always_zero():
    result = estimate_shelf_life('mango', 85.0, 'formalin')
    assert result['estimated_days'] == 0
    assert 'Formalin' in result['storage_recommendation']


def test_shelf_life_supported_fruits():
    for fruit in ['apple', 'avocado', 'banana', 'grape', 'mango', 'orange', 'pineapple', 'strawberry', 'tomato', 'watermelon']:
        res = estimate_shelf_life(fruit, 95.0, 'fresh')
        assert res['estimated_days'] > 0


def test_stratified_split_no_overlap():
    samples = []
    for fruit in ('apple', 'mango'):
        for label in (0, 1, 2):
            for i in range(10):
                samples.append({
                    'path': f'/tmp/{fruit}_{label}_{i}.jpg',
                    'fruit_type': fruit,
                    'condition': ['fresh', 'rotten', 'formalin'][label],
                    'label': label,
                    'freshness_target': 1.0 if label == 0 else 0.0,
                })

    train_set, val_set, test_set = stratified_split(samples, 0.7, 0.15, 0.15, seed=42)
    train_paths = {s['path'] for s in train_set}
    val_paths = {s['path'] for s in val_set}
    test_paths = {s['path'] for s in test_set}

    assert len(train_paths) + len(val_paths) + len(test_paths) == len(samples)
    assert train_paths.isdisjoint(val_paths)
    assert train_paths.isdisjoint(test_paths)
    assert val_paths.isdisjoint(test_paths)

    weights = compute_class_weights(train_set)
    assert set(weights.keys()) == {0, 1, 2}
    assert normalize_condition('Formalin-mixed') == 'formalin-mixed'
    assert normalize_condition('not_produce') == 'not_produce'


def test_object_gate_rejects_non_produce_with_object_name():
    laptop_preds = [
        ('n03642806', 'laptop', 0.82),
        ('n03832673', 'notebook', 0.11),
        ('n03782006', 'monitor', 0.04),
    ]
    res = classify_imagenet_predictions(laptop_preds)
    assert res['is_produce'] is False
    assert res['detected_object'] == 'Laptop'
    assert 'not appear to be a fruit or vegetable' in res['message']


def test_object_gate_accepts_fruits_and_vegetables():
    banana_preds = [('n07753592', 'banana', 0.91), ('n07747607', 'orange', 0.02)]
    assert classify_imagenet_predictions(banana_preds)['is_produce'] is True

    broccoli_preds = [('n07714990', 'broccoli', 0.87), ('n07715103', 'cauliflower', 0.05)]
    assert classify_imagenet_predictions(broccoli_preds)['is_produce'] is True

    # Fruit sitting on a plate should still pass because a produce label is in top-k
    plate_with_orange = [('n07579787', 'plate', 0.50), ('n07747607', 'orange', 0.25)]
    assert classify_imagenet_predictions(plate_with_orange)['is_produce'] is True

    # Ambiguous low-confidence prediction (e.g., mango/rotten fruit absent from ImageNet-1K) should not false-reject
    ambiguous = [('n03720891', 'maraca', 0.28), ('n02782093', 'balloon', 0.14)]
    assert classify_imagenet_predictions(ambiguous)['is_produce'] is True
