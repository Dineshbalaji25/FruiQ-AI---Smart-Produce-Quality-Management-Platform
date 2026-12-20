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

from app.models.efficientnet_model import build_efficientnet_model, unfreeze_model_for_finetuning
from data_preprocessing import (
    compute_class_weights,
    discover_dataset,
    generate_data_report,
    save_manifest,
    stratified_split,
)


def build_augmentation_layer():
    """Domain-safe augmentations that preserve color/sheen cues for formalin & rot."""
    return tf.keras.Sequential(
        [
            tf.keras.layers.RandomFlip("horizontal_and_vertical"),
            tf.keras.layers.RandomRotation(0.12),
            tf.keras.layers.RandomZoom(0.12),
            tf.keras.layers.RandomBrightness(0.08),
            tf.keras.layers.RandomContrast(0.08),
        ],
        name="produce_augmentation",
    )


def make_tf_dataset(
    samples,
    img_size=300,
    batch_size=32,
    num_classes=3,
    shuffle=False,
    augment=False,
    class_weights=None,
    fruit_to_idx=None,
    seed=42,
):
    """Creates a leak-free tf.data.Dataset from an explicit list of sample dicts."""
    paths = [s["path"] for s in samples]
    labels = [s["label"] for s in samples]
    freshness = [float(s["freshness_target"]) for s in samples]

    if class_weights is not None:
        sample_weights = [float(class_weights.get(lbl, 1.0)) for lbl in labels]
    else:
        sample_weights = [1.0] * len(samples)

    if fruit_to_idx:
        fruit_labels = [fruit_to_idx[s["fruit_type"]] for s in samples]
        ds = tf.data.Dataset.from_tensor_slices((paths, labels, freshness, sample_weights, fruit_labels))
    else:
        ds = tf.data.Dataset.from_tensor_slices((paths, labels, freshness, sample_weights))

    if shuffle:
        ds = ds.shuffle(buffer_size=max(len(samples), 1), seed=seed, reshuffle_each_iteration=True)

    aug_layer = build_augmentation_layer() if augment else None
    num_fruits = len(fruit_to_idx) if fruit_to_idx else 0

    def load_and_preprocess(*args):
        if fruit_to_idx:
            path, label, score, weight, fruit_lbl = args
        else:
            path, label, score, weight = args
            fruit_lbl = None

        raw = tf.io.read_file(path)
        img = tf.image.decode_image(raw, channels=3, expand_animations=False)
        img.set_shape([None, None, 3])
        img = tf.image.resize(img, [img_size, img_size], method="bilinear")
        img = tf.cast(img, tf.float32)

        targets = {
            "classification_head": tf.one_hot(label, num_classes),
            "freshness_head": tf.expand_dims(score, axis=-1),
        }
        weights = {
            "classification_head": weight,
            "freshness_head": tf.constant(1.0, dtype=tf.float32),
        }
        if fruit_to_idx and fruit_lbl is not None:
            targets["fruit_head"] = tf.one_hot(fruit_lbl, num_fruits)
            weights["fruit_head"] = tf.constant(1.0, dtype=tf.float32)

        return img, targets, weights

    ds = ds.map(load_and_preprocess, num_parallel_calls=tf.data.AUTOTUNE)
    ds = ds.batch(batch_size)

    if aug_layer is not None:
        ds = ds.map(
            lambda imgs, targets, weights: (aug_layer(imgs, training=True), targets, weights),
            num_parallel_calls=tf.data.AUTOTUNE,
        )

    return ds.prefetch(tf.data.AUTOTUNE)


def compile_model(model, learning_rate, total_steps=None, has_fruit_head=False):
    """Compiles the multi-head model with label smoothing and weighted losses."""
    if total_steps and total_steps > 0:
        lr_schedule = tf.keras.optimizers.schedules.CosineDecay(
            initial_learning_rate=learning_rate,
            decay_steps=total_steps,
            alpha=0.05,
        )
    else:
        lr_schedule = learning_rate

    optimizer = tf.keras.optimizers.AdamW(
        learning_rate=lr_schedule,
        weight_decay=1e-4,
        clipnorm=1.0,
    )

    losses = {
        "classification_head": tf.keras.losses.CategoricalCrossentropy(label_smoothing=0.05),
        "freshness_head": tf.keras.losses.Huber(delta=0.1),
    }
    loss_weights = {
        "classification_head": 1.0,
        "freshness_head": 0.25,
    }
    metrics = {
        "classification_head": ["accuracy"],
        "freshness_head": ["mae"],
    }

    if has_fruit_head:
        losses["fruit_head"] = tf.keras.losses.CategoricalCrossentropy(label_smoothing=0.05)
        loss_weights["fruit_head"] = 0.5
        metrics["fruit_head"] = ["accuracy"]

    model.compile(
        optimizer=optimizer,
        loss=losses,
        loss_weights=loss_weights,
        metrics=metrics,
    )


def fit_temperature_and_threshold(model, val_ds):
    """
    Fits scalar temperature scaling on validation probabilities (logit proxy)
    and selects a recall-oriented formalin safety threshold.
    """
    all_probs = []
    all_labels = []
    for imgs, targets, _ in val_ds:
        preds = model(imgs, training=False)
        probs = preds[0].numpy() if isinstance(preds, (list, tuple)) else preds.numpy()
        all_probs.append(probs)
        all_labels.append(np.argmax(targets["classification_head"].numpy(), axis=-1))

    if not all_probs:
        return {"temperature": 1.0, "formalin_threshold": 0.15}

    probs = np.concatenate(all_probs, axis=0)
    labels = np.concatenate(all_labels, axis=0)

    eps = 1e-7
    log_probs = np.log(np.clip(probs, eps, 1.0))

    best_temp = 1.0
    best_nll = float("inf")
    for temp in np.linspace(0.5, 3.0, 51):
        scaled = log_probs / temp
        scaled -= np.max(scaled, axis=-1, keepdims=True)
        exp_s = np.exp(scaled)
        cal_probs = exp_s / np.sum(exp_s, axis=-1, keepdims=True)
        nll = -np.mean(np.log(np.clip(cal_probs[np.arange(len(labels)), labels], eps, 1.0)))
        if nll < best_nll:
            best_nll = float(nll)
            best_temp = float(temp)

    # Tune formalin threshold targeting >= 95% recall on formalin (class 2) if present
    formalin_mask = labels == 2
    best_thresh = 0.15
    if np.any(formalin_mask):
        scaled = log_probs / best_temp
        scaled -= np.max(scaled, axis=-1, keepdims=True)
        exp_s = np.exp(scaled)
        cal_probs = exp_s / np.sum(exp_s, axis=-1, keepdims=True)
        formalin_scores = cal_probs[:, 2]

        for thresh in np.linspace(0.50, 0.05, 46):
            recall = float(np.mean(formalin_scores[formalin_mask] >= thresh))
            if recall >= 0.95:
                best_thresh = round(float(thresh), 3)
                break

    return {
        "temperature": round(best_temp, 3),
        "formalin_threshold": best_thresh,
        "val_nll": round(best_nll, 4),
    }


def train_pipeline(args):
    tf.keras.utils.set_random_seed(args.seed)

    if args.manifest:
        with open(args.manifest, "r", encoding="utf-8") as f:
            manifest = json.load(f)
        train_samples = manifest["splits"]["train"]
        val_samples = manifest["splits"]["val"]
        test_samples = manifest["splits"]["test"]
    else:
        samples, corrupted = discover_dataset(args.data, verify_images=args.verify_images)
        train_samples, val_samples, test_samples = stratified_split(
            samples,
            train_ratio=1.0 - args.val_split - args.test_split,
            val_ratio=args.val_split,
            test_ratio=args.test_split,
            seed=args.seed,
        )
        manifest_path = os.path.join(os.path.dirname(os.path.abspath(args.output)), "dataset_manifest.json")
        report = generate_data_report(train_samples, val_samples, test_samples, corrupted=corrupted)
        save_manifest(manifest_path, train_samples, val_samples, test_samples, report)

    fruit_to_idx = None
    if args.predict_fruit:
        fruits = sorted({s["fruit_type"] for s in train_samples + val_samples + test_samples})
        fruit_to_idx = {name: idx for idx, name in enumerate(fruits)}

    has_not_produce = any(s["label"] == 3 for s in train_samples + val_samples + test_samples)
    num_classes = 4 if has_not_produce else 3
    class_names = ["fresh", "rotten", "formalin", "not_produce"] if num_classes == 4 else ["fresh", "rotten", "formalin"]

    class_weights = compute_class_weights(train_samples, num_classes=num_classes)
    print(f"Samples -> train: {len(train_samples)}, val: {len(val_samples)}, test: {len(test_samples)} (classes={class_names})")
    print(f"Balanced class weights: {class_weights}")

    train_ds = make_tf_dataset(
        train_samples,
        img_size=args.img_size,
        batch_size=args.batch_size,
        num_classes=num_classes,
        shuffle=True,
        augment=not args.no_augment,
        class_weights=class_weights,
        fruit_to_idx=fruit_to_idx,
        seed=args.seed,
    )
    val_ds = make_tf_dataset(
        val_samples,
        img_size=args.img_size,
        batch_size=args.batch_size,
        num_classes=num_classes,
        shuffle=False,
        augment=False,
        fruit_to_idx=fruit_to_idx,
        seed=args.seed,
    )

    model = build_efficientnet_model(
        input_shape=(args.img_size, args.img_size, 3),
        num_classes=num_classes,
        dropout_rate=0.3,
        backbone_trainable=False,
        num_fruits=len(fruit_to_idx) if fruit_to_idx else None,
    )

    out_dir = os.path.dirname(os.path.abspath(args.output))
    os.makedirs(out_dir, exist_ok=True)

    callbacks_stage1 = [
        tf.keras.callbacks.ModelCheckpoint(
            filepath=args.output,
            save_best_only=True,
            monitor="val_classification_head_accuracy",
            mode="max",
        ),
        tf.keras.callbacks.EarlyStopping(
            monitor="val_classification_head_accuracy",
            mode="max",
            patience=4,
            restore_best_weights=True,
        ),
    ]

    steps_per_epoch = max(1, (len(train_samples) + args.batch_size - 1) // args.batch_size)
    has_fruit_head = fruit_to_idx is not None

    print("=== Stage 1: Head Warmup (Backbone Frozen) ===")
    compile_model(
        model,
        learning_rate=args.lr_head,
        total_steps=steps_per_epoch * args.warmup_epochs,
        has_fruit_head=has_fruit_head,
    )
    model.fit(
        train_ds,
        validation_data=val_ds,
        epochs=args.warmup_epochs,
        callbacks=callbacks_stage1,
    )

    if args.finetune_epochs > 0:
        print(f"=== Stage 2: Fine-Tuning Top {int(args.unfreeze_fraction * 100)}% Backbone (BN Frozen) ===")
        unfreeze_model_for_finetuning(model, unfreeze_fraction=args.unfreeze_fraction, freeze_bn=True)
        compile_model(
            model,
            learning_rate=args.lr_finetune,
            total_steps=steps_per_epoch * args.finetune_epochs,
            has_fruit_head=has_fruit_head,
        )
        callbacks_stage2 = [
            tf.keras.callbacks.ModelCheckpoint(
                filepath=args.output,
                save_best_only=True,
                monitor="val_classification_head_accuracy",
                mode="max",
            ),
            tf.keras.callbacks.EarlyStopping(
                monitor="val_classification_head_accuracy",
                mode="max",
                patience=6,
                restore_best_weights=True,
            ),
        ]
        model.fit(
            train_ds,
            validation_data=val_ds,
            epochs=args.finetune_epochs,
            callbacks=callbacks_stage2,
        )

    calibration = fit_temperature_and_threshold(model, val_ds)
    metrics_summary = {
        "img_size": args.img_size,
        "classes": class_names,
        "fruit_classes": list(fruit_to_idx.keys()) if fruit_to_idx else None,
        "calibration": calibration,
    }

    if test_samples:
        test_ds = make_tf_dataset(
            test_samples,
            img_size=args.img_size,
            batch_size=args.batch_size,
            num_classes=num_classes,
            shuffle=False,
            augment=False,
            fruit_to_idx=fruit_to_idx,
            seed=args.seed,
        )
        eval_results = model.evaluate(test_ds, return_dict=True)
        metrics_summary["test_metrics"] = {k: round(float(v), 4) for k, v in eval_results.items()}
        if "classification_head_accuracy" in eval_results:
            metrics_summary["accuracy"] = round(float(eval_results["classification_head_accuracy"]) * 100.0, 2)

    metrics_path = os.path.join(out_dir, "model_metrics.json")
    with open(metrics_path, "w", encoding="utf-8") as f:
        json.dump(metrics_summary, f, indent=2)

    print(f"Best model saved to: {args.output}")
    print(f"Metrics & calibration saved to: {metrics_path}")


def parse_args():
    default_model_out = os.path.join(BACKEND_DIR, "models", "trained", "efficientnet_v2.keras")
    parser = argparse.ArgumentParser(description="Train FruiQ AI EfficientNetV2S model.")
    parser.add_argument("--data", default=None, help="Path to dataset directory")
    parser.add_argument("--manifest", default=None, help="Path to pre-split dataset_manifest.json")
    parser.add_argument("--output", default=default_model_out, help="Output .keras model path")
    parser.add_argument("--img-size", type=int, default=300, help="Square input resolution (e.g. 224, 300, 384)")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--warmup-epochs", type=int, default=6)
    parser.add_argument("--finetune-epochs", type=int, default=20)
    parser.add_argument("--lr-head", type=float, default=1e-3)
    parser.add_argument("--lr-finetune", type=float, default=2e-5)
    parser.add_argument("--unfreeze-fraction", type=float, default=0.4)
    parser.add_argument("--val-split", type=float, default=0.15)
    parser.add_argument("--test-split", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--no-augment", action="store_true")
    parser.add_argument("--verify-images", action="store_true")
    parser.add_argument("--predict-fruit", action="store_true", help="Enable auxiliary fruit_head classifier")
    args = parser.parse_args()
    if not args.data and not args.manifest:
        parser.error("Provide either --data <dataset_dir> or --manifest <dataset_manifest.json>.")
    return args


if __name__ == "__main__":
    tf.get_logger().setLevel("ERROR")
    train_pipeline(parse_args())
