import base64
import io
import logging
import cv2
import numpy as np
from PIL import Image
import tensorflow as tf

logger = logging.getLogger(__name__)


def _find_target_conv_layer(model, layer_name=None):
    """Finds the best 4D feature map layer in Keras 3 / TF 2.x models."""
    if layer_name:
        try:
            return model.get_layer(layer_name)
        except Exception:
            logger.warning("Requested Grad-CAM layer '%s' not found; auto-detecting.", layer_name)

    # Prefer final convolutional activation layer (e.g., 'top_activation' in EfficientNetV2)
    preferred_names = ("top_activation", "top_conv")
    for name in preferred_names:
        try:
            layer = model.get_layer(name)
            if len(layer.output.shape) == 4:
                return layer
        except Exception:
            continue

    for layer in reversed(model.layers):
        try:
            out = getattr(layer, "output", None)
            if out is not None and len(out.shape) == 4:
                return layer
        except Exception:
            continue

    for layer in reversed(model.layers):
        lname = layer.name.lower()
        if "top_activation" in lname or "conv" in lname or "block" in lname:
            return layer

    return None


def _colorize_heatmap_rgb(norm_heatmap, target_hw):
    """Resizes normalized [0, 1] heatmap and applies JET colormap in RGB order."""
    height, width = target_hw
    resized = cv2.resize(norm_heatmap, (width, height))
    heatmap_u8 = np.uint8(np.clip(resized, 0.0, 1.0) * 255)
    heatmap_bgr = cv2.applyColorMap(heatmap_u8, cv2.COLORMAP_JET)
    return cv2.cvtColor(heatmap_bgr, cv2.COLOR_BGR2RGB)


def generate_gradcam(model, img_array, class_index, layer_name=None):
    """
    Generates a Grad-CAM RGB heatmap for a given image array (1, H, W, 3) and Keras model.
    """
    height, width = int(img_array.shape[1]), int(img_array.shape[2])

    if model is None:
        heatmap = np.zeros((height, width), dtype=np.float32)
        return _colorize_heatmap_rgb(heatmap, (height, width))

    try:
        target_layer = _find_target_conv_layer(model, layer_name=layer_name)
        if target_layer is None:
            raise RuntimeError("No 4D convolutional layer found for Grad-CAM.")

        grad_model = tf.keras.models.Model(
            inputs=model.inputs,
            outputs=[target_layer.output, model.outputs],
        )

        with tf.GradientTape() as tape:
            inputs = tf.cast(img_array, tf.float32)
            conv_outputs, predictions = grad_model(inputs, training=False)

            # Unwrap nested output lists returned by Keras 3 Functional models
            while isinstance(predictions, (list, tuple)):
                predictions = predictions[0]

            loss = predictions[:, class_index]

        grads = tape.gradient(loss, conv_outputs)
        if grads is None:
            raise RuntimeError("Gradients w.r.t. target conv layer are None.")

        pooled_grads = tf.reduce_mean(grads, axis=(0, 1, 2))
        conv_map = conv_outputs[0]
        heatmap = tf.squeeze(conv_map @ pooled_grads[..., tf.newaxis])

        heatmap = tf.maximum(heatmap, 0) / (tf.reduce_max(heatmap) + 1e-10)
        return _colorize_heatmap_rgb(heatmap.numpy(), (height, width))

    except Exception as exc:
        logger.warning("Grad-CAM failed (%s); falling back to intensity map.", exc, exc_info=True)
        img_gray = cv2.cvtColor(np.clip(img_array[0], 0, 255).astype("uint8"), cv2.COLOR_RGB2GRAY)
        blurred = cv2.GaussianBlur(img_gray, (21, 21), 0).astype(np.float32)
        norm = (blurred - blurred.min()) / (blurred.max() - blurred.min() + 1e-10)
        return _colorize_heatmap_rgb(norm, (height, width))


def overlay_heatmap(img_array, heatmap, alpha=0.4):
    """
    Overlays an RGB heatmap on top of the original RGB image (1, H, W, 3)
    and returns a base64-encoded JPEG string.
    """
    img = np.clip(img_array[0], 0, 255).astype("uint8")
    if heatmap.shape[:2] != img.shape[:2]:
        heatmap = cv2.resize(heatmap, (img.shape[1], img.shape[0]))

    superimposed_img = cv2.addWeighted(img, 1 - alpha, heatmap, alpha, 0)

    pil_img = Image.fromarray(superimposed_img)
    buff = io.BytesIO()
    pil_img.save(buff, format="JPEG", quality=90)
    return base64.b64encode(buff.getvalue()).decode("utf-8")
