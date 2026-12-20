import logging
import os

logger = logging.getLogger(__name__)

# ImageNet-1K synset labels that correspond to fruits, vegetables, or edible fungi
IMAGENET_PRODUCE_LABELS = {
    "granny_smith",
    "strawberry",
    "orange",
    "lemon",
    "fig",
    "pineapple",
    "banana",
    "jackfruit",
    "custard_apple",
    "pomegranate",
    "bell_pepper",
    "cucumber",
    "zucchini",
    "broccoli",
    "cauliflower",
    "head_cabbage",
    "artichoke",
    "cardoon",
    "acorn_squash",
    "butternut_squash",
    "spaghetti_squash",
    "corn",
    "ear",
    "mushroom",
    "agaric",
    "bolete",
    "gyromitra",
    "hen-of-the-woods",
    "earthstar",
    "stinkhorn",
    "coral_fungus",
    "hip",
    "buckeye",
    "acorn",
    "rapeseed",
}

# Friendly display names for ImageNet produce labels
PRODUCE_DISPLAY_ALIASES = {
    "granny_smith": "Apple",
    "ear": "Corn",
    "hip": "Rose Hip",
}

# Labels that often co-occur with produce photos (plates/bowls) or visually overlap
# with non-ImageNet fruits (e.g., watermelon, tomato, grape, mango); require higher
# confidence before rejecting an image as non-produce.
CONFUSABLE_OR_CONTEXT_LABELS = {
    "plate",
    "bowl",
    "mixing_bowl",
    "soup_bowl",
    "tray",
    "wooden_spoon",
    "ladle",
    "basket",
    "shopping_basket",
    "hamper",
    "grocery_store",
    "dining_table",
    "tablecloth",
    "maraca",
    "balloon",
    "marble",
    "ping-pong_ball",
    "tennis_ball",
    "soccer_ball",
    "rugby_ball",
    "croquet_ball",
    "punching_bag",
    "golf_ball",
    "baseball",
    "volleyball",
    "basketball",
    "pot",
    "vase",
    "bucket",
    "pitcher",
    "goblet",
    "jar",
    "plastic_bag",
}


def format_object_label(raw_label):
    """Formats an ImageNet label like 'cellular_telephone' into 'Cellular Telephone'."""
    key = raw_label.strip().lower()
    if key in PRODUCE_DISPLAY_ALIASES:
        return PRODUCE_DISPLAY_ALIASES[key]
    return raw_label.replace("_", " ").strip().title()


def classify_imagenet_predictions(decoded_top_k, standard_reject_threshold=0.25, confusable_reject_threshold=0.65):
    """
    Pure decision logic over decoded ImageNet top-K predictions: [(class_id, label, score), ...].
    Returns dict with is_produce, detected_object, confidence, top_objects, matched_produce, message.
    """
    if not decoded_top_k:
        return {
            "is_produce": True,
            "detected_object": None,
            "raw_label": None,
            "confidence": 0.0,
            "top_objects": [],
            "matched_produce": None,
            "message": None,
        }

    top_objects = [
        {
            "label": format_object_label(label),
            "raw_label": label,
            "confidence": round(float(score), 4),
        }
        for _, label, score in decoded_top_k
    ]

    # Check if any top prediction is a known ImageNet fruit/vegetable
    for _, label, score in decoded_top_k:
        norm = label.strip().lower()
        if norm in IMAGENET_PRODUCE_LABELS and float(score) >= 0.03:
            display_produce = format_object_label(label)
            return {
                "is_produce": True,
                "detected_object": display_produce,
                "raw_label": label,
                "confidence": round(float(score), 4),
                "top_objects": top_objects,
                "matched_produce": display_produce,
                "message": None,
            }

    top_raw = decoded_top_k[0][1]
    top_norm = top_raw.strip().lower()
    top_score = float(decoded_top_k[0][2])
    display_name = format_object_label(top_raw)

    threshold = (
        confusable_reject_threshold
        if top_norm in CONFUSABLE_OR_CONTEXT_LABELS
        else standard_reject_threshold
    )

    if top_score >= threshold:
        return {
            "is_produce": False,
            "detected_object": display_name,
            "raw_label": top_raw,
            "confidence": round(top_score, 4),
            "top_objects": top_objects,
            "matched_produce": None,
            "message": (
                f"Detected '{display_name}' ({top_score * 100:.1f}% confidence). "
                "This does not appear to be a fruit or vegetable."
            ),
        }

    # Low-confidence ambiguous prediction: allow produce model to decide (avoid false rejections
    # on fruits absent from ImageNet-1K such as mango, watermelon, avocado, or rotten produce).
    return {
        "is_produce": True,
        "detected_object": display_name,
        "raw_label": top_raw,
        "confidence": round(top_score, 4),
        "top_objects": top_objects,
        "matched_produce": None,
        "message": None,
    }


class ObjectGate:
    """
    Lightweight ImageNet-1K object gate (EfficientNetV2B0) that detects non-produce objects
    and identifies what object is in the image before produce quality grading runs.
    """

    def __init__(self, enabled=True):
        self.model = None
        self.enabled = enabled and os.environ.get("DISABLE_OBJECT_GATE", "0") != "1"
        if not self.enabled:
            return

        try:
            import tensorflow as tf
            self.model = tf.keras.applications.EfficientNetV2B0(
                include_top=True,
                weights="imagenet",
            )
            logger.info("ObjectGate (EfficientNetV2B0 ImageNet-1K) loaded successfully.")
        except Exception as exc:
            logger.warning("ObjectGate disabled (could not load ImageNet weights): %s", exc)
            self.model = None

    def inspect_batch(self, batch_array):
        """
        Inspects a float32 batch (N, H, W, 3) in [0, 255].
        Returns a list of decision dicts aligned with batch_array.
        """
        if self.model is None:
            return [
                classify_imagenet_predictions([])
                for _ in range(len(batch_array))
            ]

        import tensorflow as tf
        resized = batch_array
        if batch_array.shape[1] != 224 or batch_array.shape[2] != 224:
            resized = tf.image.resize(batch_array, [224, 224], method="bilinear").numpy()

        preds = self.model(resized, training=False).numpy()
        decoded_batch = tf.keras.applications.efficientnet_v2.decode_predictions(preds, top=5)
        return [classify_imagenet_predictions(top5) for top5 in decoded_batch]

    def inspect(self, img_array):
        """Inspects a single image array (1, H, W, 3) in [0, 255]."""
        return self.inspect_batch(img_array)[0]
