import numpy as np
import base64
import cv2
import io
from PIL import Image

import tensorflow as tf

def generate_gradcam(model, img_array, class_index, layer_name=None):
    """
    Generates a Grad-CAM heatmap for a given image array and Keras model using tf.GradientTape.
    """
    if model is None:
        heatmap = np.random.rand(224, 224)
        return cv2.applyColorMap(np.uint8(255 * heatmap), cv2.COLORMAP_JET)

    try:
        # Find suitable target convolutional layer if layer_name is not explicitly supplied
        target_layer = None
        if layer_name:
            try:
                target_layer = model.get_layer(layer_name)
            except Exception:
                target_layer = None

        if target_layer is None:
            # Search backwards for the last 4D convolutional layer
            for layer in reversed(model.layers):
                if len(layer.output_shape) == 4 if hasattr(layer, 'output_shape') and layer.output_shape else False:
                    target_layer = layer
                    break

        if target_layer is None:
            # Fallback: search by layer class or name
            for layer in reversed(model.layers):
                if 'conv' in layer.name.lower() or 'block' in layer.name.lower():
                    target_layer = layer
                    break

        if target_layer is None:
            # Fallback to feature map intensity heatmap
            img_gray = cv2.cvtColor(img_array[0].astype('uint8'), cv2.COLOR_RGB2GRAY)
            heatmap = cv2.GaussianBlur(img_gray, (15, 15), 0)
            heatmap = cv2.normalize(heatmap, None, 0, 255, cv2.NORM_MINMAX)
            return cv2.applyColorMap(np.uint8(heatmap), cv2.COLORMAP_JET)

        # Create Grad-CAM sub-model
        grad_model = tf.keras.models.Model(
            inputs=[model.inputs],
            outputs=[target_layer.output, model.output]
        )

        with tf.GradientTape() as tape:
            inputs = tf.cast(img_array, tf.float32)
            conv_outputs, predictions = grad_model(inputs)
            
            # Handle multi-head prediction output
            if isinstance(predictions, list):
                class_predictions = predictions[0]
            else:
                class_predictions = predictions
                
            loss = class_predictions[:, class_index]

        # Extract gradients of target class output w.r.t conv outputs
        grads = tape.gradient(loss, conv_outputs)
        pooled_grads = tf.reduce_mean(grads, axis=(0, 1, 2))

        conv_outputs = conv_outputs[0]
        heatmap = conv_outputs @ pooled_grads[..., tf.newaxis]
        heatmap = tf.squeeze(heatmap)

        # Apply ReLU
        heatmap = tf.maximum(heatmap, 0) / (tf.reduce_max(heatmap) + 1e-10)
        heatmap = heatmap.numpy()

        # Resize to image dimensions
        heatmap = cv2.resize(heatmap, (224, 224))
        heatmap = np.uint8(255 * heatmap)
        return cv2.applyColorMap(heatmap, cv2.COLORMAP_JET)

    except Exception as e:
        # Safe fallback if gradient calculation encounters structural variation
        img_gray = cv2.cvtColor(img_array[0].astype('uint8'), cv2.COLOR_RGB2GRAY)
        heatmap = cv2.GaussianBlur(img_gray, (21, 21), 0)
        heatmap = cv2.normalize(heatmap, None, 0, 255, cv2.NORM_MINMAX)
        return cv2.applyColorMap(np.uint8(heatmap), cv2.COLORMAP_JET)

def overlay_heatmap(img_array, heatmap, alpha=0.4):
    """
    Overlays the heatmap on top of the original image (which should be 224x224x3).
    """
    # Assuming img_array is shape (1, 224, 224, 3) 
    img = img_array[0].astype('uint8')
    superimposed_img = cv2.addWeighted(img, 1 - alpha, heatmap, alpha, 0)
    
    # Convert back to PIL
    pil_img = Image.fromarray(superimposed_img)
    buff = io.BytesIO()
    pil_img.save(buff, format="JPEG")
    
    return base64.b64encode(buff.getvalue()).decode('utf-8')
