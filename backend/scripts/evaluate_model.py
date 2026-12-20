import argparse
import json
import os
import sys
import numpy as np
import tensorflow as tf

SCRIPTS_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.abspath(os.path.join(SCRIPTS_DIR, ".."))
sys.path.insert(0, BACKEND_DIR)
sys.path.insert(0, SCRIPTS_DIR)

from data_preprocessing import discover_dataset
from train_model import make_tf_dataset

CLASS_NAMES = ["fresh", "rotten", "formalin"]


def compute_classification_metrics(y_true, y_probs, num_classes=3):
    """Computes accuracy, confusion matrix, per-class P/R/F1, macro-F1, and ECE using NumPy."""
    y_pred = np.argmax(y_probs, axis=-1)
    accuracy = float(np.mean(y_pred == y_true))

    cm = np.zeros((num_classes, num_classes), dtype=int)
    for t, p in zip(y_true, y_pred):
        cm[int(t), int(p)] += 1

    per_class = {}
    f1_scores = []
    for idx, name in enumerate(CLASS_NAMES[:num_classes]):
        tp = int(cm[idx, idx])
        fp = int(np.sum(cm[:, idx]) - tp)
        fn = int(np.sum(cm[idx, :]) - tp)
        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * precision * recall / (precision + recall)) if (precision + recall) > 0 else 0.0
        f1_scores.append(f1)
        per_class[name] = {
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
            "support": int(np.sum(cm[idx, :])),
        }

    # Expected Calibration Error (10 bins)
    confidences = np.max(y_probs, axis=-1)
    correct = (y_pred == y_true).astype(float)
    ece = 0.0
    bins = np.linspace(0.0, 1.0, 11)
    for b_start, b_end in zip(bins[:-1], bins[1:]):
        mask = (confidences > b_start) & (confidences <= b_end)
        if np.any(mask):
            ece += (np.sum(mask) / len(y_true)) * abs(float(np.mean(correct[mask])) - float(np.mean(confidences[mask])))

    return {
        "accuracy": round(accuracy * 100.0, 2),
        "macro_f1": round(float(np.mean(f1_scores)), 4),
        "ece": round(float(ece), 4),
        "confusion_matrix": cm.tolist(),
        "per_class": per_class,
    }


def evaluate(args):
    model = tf.keras.models.load_model(args.model, compile=False)
    input_shape = model.input_shape
    img_size = int(input_shape[1]) if input_shape and input_shape[1] else 224

    if args.manifest:
        with open(args.manifest, "r", encoding="utf-8") as f:
            manifest = json.load(f)
        samples = manifest["splits"].get(args.split) or manifest["splits"].get("val")
    else:
        samples, _ = discover_dataset(args.data, verify_images=False)

    ds = make_tf_dataset(
        samples,
        img_size=img_size,
        batch_size=args.batch_size,
        shuffle=False,
        augment=False,
    )

    all_probs = []
    all_labels = []
    all_fresh_pred = []
    all_fresh_true = []

    for imgs, targets, _ in ds:
        preds = model(imgs, training=False)
        if isinstance(preds, (list, tuple)):
            probs = preds[0].numpy()
            fresh_pred = preds[1].numpy().reshape(-1) if len(preds) > 1 else None
        else:
            probs = preds.numpy()
            fresh_pred = None

        all_probs.append(probs)
        all_labels.append(np.argmax(targets["classification_head"].numpy(), axis=-1))
        if fresh_pred is not None:
            all_fresh_pred.append(fresh_pred)
            all_fresh_true.append(targets["freshness_head"].numpy().reshape(-1))

    y_probs = np.concatenate(all_probs, axis=0)
    y_true = np.concatenate(all_labels, axis=0)

    report = compute_classification_metrics(y_true, y_probs)
    report["num_samples"] = int(len(y_true))
    report["img_size"] = img_size

    if all_fresh_pred:
        fp = np.concatenate(all_fresh_pred)
        ft = np.concatenate(all_fresh_true)
        report["freshness_mae"] = round(float(np.mean(np.abs(fp - ft))) * 100.0, 2)

    # Error breakdown by fruit type
    y_pred = np.argmax(y_probs, axis=-1)
    by_fruit = {}
    for idx, sample in enumerate(samples):
        fruit = sample["fruit_type"]
        entry = by_fruit.setdefault(fruit, {"total": 0, "correct": 0})
        entry["total"] += 1
        if int(y_pred[idx]) == int(y_true[idx]):
            entry["correct"] += 1
    for fruit, stats in by_fruit.items():
        stats["accuracy"] = round((stats["correct"] / stats["total"]) * 100.0, 2) if stats["total"] else 0.0
    report["by_fruit"] = by_fruit

    out_path = args.output or os.path.join(os.path.dirname(os.path.abspath(args.model)), "evaluation_report.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print(json.dumps(report, indent=2))
    print(f"Evaluation report saved to {out_path}")


def parse_args():
    default_model = os.path.join(BACKEND_DIR, "models", "trained", "efficientnet_v2.keras")
    parser = argparse.ArgumentParser(description="Evaluate FruiQ AI model on test/validation data.")
    parser.add_argument("--model", default=default_model, help="Path to .keras model")
    parser.add_argument("--manifest", default=None, help="Path to dataset_manifest.json")
    parser.add_argument("--split", default="test", choices=["train", "val", "test"])
    parser.add_argument("--data", default=None, help="Alternative raw dataset directory")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--output", default=None, help="Output JSON report path")
    args = parser.parse_args()
    if not args.manifest and not args.data:
        parser.error("Provide either --manifest or --data.")
    return args


if __name__ == "__main__":
    evaluate(parse_args())
