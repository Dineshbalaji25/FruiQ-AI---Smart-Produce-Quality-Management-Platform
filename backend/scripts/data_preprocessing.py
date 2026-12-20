import argparse
from collections import Counter, defaultdict
import json
import os
import random

VALID_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}

# Canonical label mapping matching PredictionService.classes ordering
CLASS_MAP = {
    "fresh": 0,
    "rotten": 1,
    "formalin-mixed": 2,
    "formalin": 2,
    "not_produce": 3,
    "non-produce": 3,
    "non_produce": 3,
    "not_fruit": 3,
    "other": 3,
}

CONDITION_NAMES = {
    0: "fresh",
    1: "rotten",
    2: "formalin",
    3: "not_produce",
}

FRESHNESS_TARGET_MAP = {
    0: 0.95,  # Fresh
    1: 0.05,  # Rotten
    2: 0.0,   # Formalin-mixed (unsafe)
    3: 0.0,   # Not produce
}


def normalize_condition(raw_condition):
    """Normalizes folder names like 'Formalin-mixed' or 'Fresh' to canonical keys."""
    key = raw_condition.strip().lower()
    if key not in CLASS_MAP:
        raise ValueError(
            f"Unrecognized condition label '{raw_condition}'. "
            f"Expected one of: {sorted(CLASS_MAP.keys())}"
        )
    return key


def discover_dataset(raw_dir, verify_images=False):
    """
    Walks raw_dir expecting structure <raw_dir>/<fruit_type>/<condition>/<image_file>
    or <raw_dir>/<condition>/<image_file>.
    Returns a list of sample dicts: {path, fruit_type, condition, label, freshness_target}.
    """
    if not os.path.isdir(raw_dir):
        raise FileNotFoundError(f"Dataset directory does not exist: {raw_dir}")

    samples = []
    corrupted = []

    for root, _, files in os.walk(raw_dir):
        for filename in sorted(files):
            ext = os.path.splitext(filename)[1].lower()
            if ext not in VALID_EXTENSIONS:
                continue

            full_path = os.path.join(root, filename)
            rel_parts = os.path.relpath(full_path, raw_dir).split(os.sep)

            if len(rel_parts) >= 3:
                fruit_type = rel_parts[-3].strip().lower()
                raw_condition = rel_parts[-2]
            elif len(rel_parts) == 2:
                fruit_type = "unknown"
                raw_condition = rel_parts[0]
            else:
                raise ValueError(
                    f"Cannot infer class folder for file '{full_path}'. "
                    "Expected <raw_dir>/<fruit>/<condition>/<image> or <raw_dir>/<condition>/<image>."
                )

            norm_cond = normalize_condition(raw_condition)
            label = CLASS_MAP[norm_cond]

            if verify_images:
                try:
                    from PIL import Image
                    with Image.open(full_path) as img:
                        img.verify()
                except Exception as exc:
                    corrupted.append({"path": full_path, "error": str(exc)})
                    continue

            samples.append({
                "path": os.path.abspath(full_path),
                "fruit_type": fruit_type,
                "condition": CONDITION_NAMES[label],
                "label": label,
                "freshness_target": FRESHNESS_TARGET_MAP[label],
            })

    if not samples:
        raise RuntimeError(f"No valid images found under '{raw_dir}'.")

    return samples, corrupted


def stratified_split(samples, train_ratio=0.70, val_ratio=0.15, test_ratio=0.15, seed=42):
    """
    Deterministic stratified split by (fruit_type, label) so every fruit & condition
    is proportionally represented in train, val, and test with zero overlap.
    """
    total = train_ratio + val_ratio + test_ratio
    if abs(total - 1.0) > 1e-6:
        raise ValueError(f"Split ratios must sum to 1.0, got {total:.4f}")

    rng = random.Random(seed)
    strata = defaultdict(list)
    for sample in samples:
        strata[(sample["fruit_type"], sample["label"])].append(sample)

    train_set, val_set, test_set = [], [], []
    for key in sorted(strata.keys()):
        group = list(strata[key])
        rng.shuffle(group)
        n = len(group)
        n_val = max(1, round(n * val_ratio)) if n >= 5 else (1 if n >= 3 else 0)
        n_test = max(1, round(n * test_ratio)) if n >= 5 else 0
        n_train = n - n_val - n_test

        if n_train < 1:
            n_train = max(1, n - n_val)
            n_test = max(0, n - n_train - n_val)

        val_set.extend(group[:n_val])
        test_set.extend(group[n_val:n_val + n_test])
        train_set.extend(group[n_val + n_test:])

    rng.shuffle(train_set)
    rng.shuffle(val_set)
    rng.shuffle(test_set)
    return train_set, val_set, test_set


def compute_class_weights(samples, num_classes=3):
    """Computes inverse-frequency balanced class weights for imbalanced datasets."""
    counts = Counter(s["label"] for s in samples)
    total = len(samples)
    weights = {}
    for cls_idx in range(num_classes):
        cls_count = counts.get(cls_idx, 0)
        weights[cls_idx] = (total / (num_classes * cls_count)) if cls_count > 0 else 1.0
    return weights


def generate_data_report(train_set, val_set, test_set, corrupted=None):
    """Builds a summary dictionary of split sizes, class distribution, and fruits."""
    def summarize(items):
        return {
            "total": len(items),
            "by_condition": dict(Counter(item["condition"] for item in items)),
            "by_fruit": dict(Counter(item["fruit_type"] for item in items)),
        }

    return {
        "train": summarize(train_set),
        "val": summarize(val_set),
        "test": summarize(test_set),
        "corrupted_count": len(corrupted or []),
        "corrupted_files": corrupted or [],
    }


def save_manifest(output_path, train_set, val_set, test_set, report):
    """Writes the deterministic split manifest and report to JSON."""
    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    payload = {
        "report": report,
        "splits": {
            "train": train_set,
            "val": val_set,
            "test": test_set,
        },
    }
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)
    return output_path


def main():
    parser = argparse.ArgumentParser(description="Preprocess and split produce dataset.")
    parser.add_argument("--data", required=True, help="Path to raw dataset directory")
    parser.add_argument("--output", default="./dataset_manifest.json", help="Output JSON manifest path")
    parser.add_argument("--train-ratio", type=float, default=0.70)
    parser.add_argument("--val-ratio", type=float, default=0.15)
    parser.add_argument("--test-ratio", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--verify-images", action="store_true", help="Verify each image with PIL")
    args = parser.parse_args()

    samples, corrupted = discover_dataset(args.data, verify_images=args.verify_images)
    train_set, val_set, test_set = stratified_split(
        samples,
        train_ratio=args.train_ratio,
        val_ratio=args.val_ratio,
        test_ratio=args.test_ratio,
        seed=args.seed,
    )
    report = generate_data_report(train_set, val_set, test_set, corrupted=corrupted)
    save_manifest(args.output, train_set, val_set, test_set, report)

    print(f"Discovered {len(samples)} valid images ({len(corrupted)} corrupted).")
    print(f"Split -> train: {len(train_set)}, val: {len(val_set)}, test: {len(test_set)}")
    print(f"Class weights (train): {compute_class_weights(train_set)}")
    print(f"Manifest saved to {args.output}")


if __name__ == "__main__":
    main()
