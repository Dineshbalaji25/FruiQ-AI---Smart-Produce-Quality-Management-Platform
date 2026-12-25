import datetime
import json
import logging
import os
import uuid
import numpy as np
import tensorflow as tf

from .freshness_scorer import calculate_freshness_score, determine_grade
from .gradcam_generator import generate_gradcam, overlay_heatmap
from .image_processor import ImageProcessor
from .object_gate import ObjectGate
from .shelf_life_predictor import estimate_shelf_life

logger = logging.getLogger(__name__)


def _patch_keras_quantization_config():
    """Handles mismatched Keras minor versions where Dense/Layer saves quantization_config."""
    import keras

    if getattr(keras.layers.Layer.__init__, "_fruiq_patched", False):
        return
    original_layer_init = keras.layers.Layer.__init__

    def patched_layer_init(self, *args, **kwargs):
        kwargs.pop("quantization_config", None)
        original_layer_init(self, *args, **kwargs)

    patched_layer_init._fruiq_patched = True
    keras.layers.Layer.__init__ = patched_layer_init


def _apply_temperature(probs, temperature):
    """Applies temperature scaling to softmax probabilities via log-prob rescaling."""
    if temperature is None or abs(temperature - 1.0) < 1e-4:
        return probs
    eps = 1e-7
    log_p = np.log(np.clip(probs, eps, 1.0)) / float(temperature)
    log_p -= np.max(log_p, axis=-1, keepdims=True)
    exp_p = np.exp(log_p)
    return exp_p / np.sum(exp_p, axis=-1, keepdims=True)


class PredictionService:
    def __init__(self, model_path=None, enable_object_gate=True):
        self.model_path = model_path
        self.classes = ["fresh", "rotten", "formalin"]
        self.model = None
        self.target_size = (224, 224)
        self.temperature = 1.0
        self.formalin_threshold = 0.15
        self.model_version = "v1.3.0"
        self.fruit_classes = None

        candidate_paths = []
        if self.model_path:
            candidate_paths.append(self.model_path)
        candidate_paths.extend([
            "./backend/models/trained/efficientnet_v2.keras",
            "./models/trained/efficientnet_v2.keras",
            "../models/trained/efficientnet_v2.keras",
            "/app/backend/models/trained/efficientnet_v2.keras",
            "/app/models/trained/efficientnet_v2.keras",
        ])

        target_path = next((p for p in candidate_paths if p and os.path.exists(p)), None)
        self.resolved_model_path = target_path

        if target_path:
            abs_path = os.path.abspath(target_path)
            logger.info("Model file found at: %s (%d bytes)", abs_path, os.path.getsize(target_path))
            _patch_keras_quantization_config()
            try:
                self.model = tf.keras.models.load_model(target_path, compile=False)
                input_shape = getattr(self.model, "input_shape", None)
                if input_shape and len(input_shape) >= 3 and input_shape[1] and input_shape[2]:
                    self.target_size = (int(input_shape[1]), int(input_shape[2]))
                self._load_sidecar_metrics(os.path.dirname(abs_path))
                logger.info(
                    "Model loaded successfully (input_size=%s, temp=%.3f, formalin_thresh=%.3f).",
                    self.target_size,
                    self.temperature,
                    self.formalin_threshold,
                )
            except Exception as exc:
                logger.error("Error loading TF model: %s", exc, exc_info=True)
        else:
            logger.warning("Model file not found in any candidate locations: %s", candidate_paths)

        self.processor = ImageProcessor(target_size=self.target_size)
        self.object_gate = ObjectGate(enabled=enable_object_gate)

    def _load_sidecar_metrics(self, model_dir):
        metrics_path = os.path.join(model_dir, "model_metrics.json")
        if not os.path.exists(metrics_path):
            return
        try:
            with open(metrics_path, "r", encoding="utf-8") as f:
                data = json.load(f)
            if isinstance(data.get("classes"), list) and len(data["classes"]) >= 3:
                self.classes = data["classes"]
            cal = data.get("calibration", {})
            self.temperature = float(cal.get("temperature", self.temperature))
            self.formalin_threshold = float(cal.get("formalin_threshold", self.formalin_threshold))
            self.fruit_classes = data.get("fruit_classes")
        except Exception as exc:
            logger.warning("Could not parse model_metrics.json: %s", exc)

    def _forward_batch(self, batch_array, use_tta=True):
        """Runs a forward pass (with optional horizontal-flip TTA) and returns (class_probs, reg_preds)."""
        preds = self.model(batch_array, training=False)
        if isinstance(preds, (list, tuple)):
            class_probs = preds[0].numpy()
            reg_preds = preds[1].numpy() if len(preds) > 1 else None
        else:
            class_probs = preds.numpy()
            reg_preds = None

        if use_tta:
            flipped = batch_array[:, :, ::-1, :]
            preds_flip = self.model(flipped, training=False)
            if isinstance(preds_flip, (list, tuple)):
                flip_probs = preds_flip[0].numpy()
                flip_reg = preds_flip[1].numpy() if len(preds_flip) > 1 else None
            else:
                flip_probs = preds_flip.numpy()
                flip_reg = None

            class_probs = 0.5 * (class_probs + flip_probs)
            if reg_preds is not None and flip_reg is not None:
                reg_preds = 0.5 * (reg_preds + flip_reg)

        class_probs = _apply_temperature(class_probs, self.temperature)
        return class_probs, reg_preds

    def _build_non_produce_response(self, gate_result, fruit_type="apple"):
        detected_obj = gate_result.get("detected_object") or "Unknown Object"
        confidence = float(gate_result.get("confidence", 0.0))
        message = gate_result.get("message") or (
            f"Detected '{detected_obj}'. This does not appear to be a fruit or vegetable."
        )

        return {
            "is_produce": False,
            "message": message,
            "object_detection": {
                "detected_object": detected_obj,
                "confidence": confidence,
                "top_objects": gate_result.get("top_objects", []),
            },
            "prediction": {
                "class": "not_produce",
                "detected_object": detected_obj,
                "confidence": confidence,
                "freshness_score": 0.0,
                "grade": "N/A",
                "is_uncertain": False,
                "probabilities": {"fresh": 0.0, "rotten": 0.0, "formalin": 0.0},
            },
            "safety": {
                "formalin_detected": False,
                "confidence": 0.0,
                "safe_for_consumption": False,
            },
            "metadata": {
                "fruit_type": fruit_type,
                "detected_produce": None,
                "prediction_id": str(uuid.uuid4()),
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
                "model_version": self.model_version,
            },
        }

    def _build_response(
        self,
        class_probs,
        reg_pred,
        img_array,
        include_gradcam=False,
        include_shelf_life=False,
        fruit_type="apple",
        gate_result=None,
    ):
        pred_idx = int(np.argmax(class_probs))
        pred_class = self.classes[pred_idx] if pred_idx < len(self.classes) else "unknown"

        if pred_class == "not_produce":
            fallback_gate = gate_result or {
                "detected_object": "Non-Produce Object",
                "confidence": float(class_probs[pred_idx]),
                "top_objects": [],
                "message": "This does not appear to be a fruit or vegetable.",
            }
            return self._build_non_produce_response(fallback_gate, fruit_type=fruit_type)

        probabilities = {
            name: float(class_probs[i]) if i < len(class_probs) else 0.0
            for i, name in enumerate(self.classes)
        }
        confidence = float(class_probs[pred_idx]) if pred_idx < len(class_probs) else 0.0
        is_uncertain = confidence < 0.55 or pred_class not in ("fresh", "rotten", "formalin")

        formalin_prob = probabilities.get("formalin", 0.0)
        formalin_detected = pred_class == "formalin" or formalin_prob > self.formalin_threshold

        prob_score = float(calculate_freshness_score({
            "fresh": probabilities.get("fresh", 0.0),
            "rotten": probabilities.get("rotten", 0.0),
            "formalin": formalin_prob,
        }))
        if reg_pred is not None:
            reg_score = max(0.0, min(100.0, float(reg_pred[0]) * 100.0))
            freshness_score = 0.5 * reg_score + 0.5 * prob_score
        else:
            freshness_score = prob_score

        if formalin_detected:
            freshness_score = min(freshness_score, 25.0)
        elif pred_class == "rotten":
            freshness_score = min(freshness_score, 45.0)

        freshness_score = round(freshness_score, 1)
        warning = formalin_detected or pred_class == "rotten" or freshness_score < 30
        if warning:
            grade = "Reject"
        elif is_uncertain:
            grade = "Review"
        else:
            grade = determine_grade(freshness_score)

        base_brix = 11.0 if fruit_type == "apple" else 10.0
        variance = (freshness_score / 100.0) * 4.0
        estimated_brix = round(base_brix + variance, 1)
        if pred_class == "rotten":
            estimated_brix = round(max(8.0, estimated_brix - 2.5), 1)

        response = {
            "is_produce": True,
            "object_detection": {
                "detected_object": gate_result.get("detected_object") if gate_result else None,
                "confidence": gate_result.get("confidence") if gate_result else None,
                "matched_produce": gate_result.get("matched_produce") if gate_result else None,
                "top_objects": gate_result.get("top_objects", []) if gate_result else [],
            },
            "prediction": {
                "class": pred_class,
                "confidence": confidence,
                "freshness_score": freshness_score,
                "grade": grade,
                "estimated_brix": estimated_brix,
                "is_uncertain": is_uncertain,
                "probabilities": probabilities,
            },
            "safety": {
                "formalin_detected": formalin_detected,
                "confidence": formalin_prob,
                # A photograph can flag concerns but cannot establish food safety.
                "safe_for_consumption": False if warning else None,
            },
            "metadata": {
                "fruit_type": fruit_type,
                "detected_produce": gate_result.get("matched_produce") if gate_result else None,
                "prediction_id": str(uuid.uuid4()),
                "timestamp": datetime.datetime.now(datetime.timezone.utc).isoformat().replace("+00:00", "Z"),
                "model_version": self.model_version,
            },
        }

        if include_shelf_life:
            response["shelf_life"] = estimate_shelf_life(
                fruit_type, freshness_score, "formalin" if formalin_detected else pred_class,
                is_uncertain=is_uncertain,
            )

        if include_gradcam:
            heatmap = generate_gradcam(self.model, img_array, pred_idx)
            overlay = overlay_heatmap(img_array, heatmap)
            response["visualization"] = {
                "gradcam_url": None,
                "heatmap_overlay": overlay,
            }

        return response

    def predict(self, file_stream, include_gradcam=False, include_shelf_life=False, fruit_type="apple", use_tta=True):
        if not self.processor.validate_image(file_stream):
            raise ValueError("Invalid image file format or corrupted file.")

        if self.model is None:
            raise RuntimeError("Model not loaded. Check MODEL_PATH config and that the .keras file exists.")

        img_array = self.processor.preprocess_image(file_stream)
        gate_result = self.object_gate.inspect(img_array)
        if not gate_result["is_produce"]:
            return self._build_non_produce_response(gate_result, fruit_type=fruit_type)

        class_probs_batch, reg_preds_batch = self._forward_batch(img_array, use_tta=use_tta)

        return self._build_response(
            class_probs=class_probs_batch[0],
            reg_pred=reg_preds_batch[0] if reg_preds_batch is not None else None,
            img_array=img_array,
            include_gradcam=include_gradcam,
            include_shelf_life=include_shelf_life,
            fruit_type=fruit_type,
            gate_result=gate_result,
        )

    def predict_batch(self, file_streams, include_gradcam=False, include_shelf_life=False, fruit_type="apple", use_tta=False):
        """
        Runs object gating + a single vectorized forward pass for all valid produce images in a batch.
        Returns a list aligned with input file_streams containing prediction dicts or {'error': ...}.
        """
        if self.model is None:
            raise RuntimeError("Model not loaded. Check MODEL_PATH config and that the .keras file exists.")

        results = [None] * len(file_streams)
        valid_indices = []
        valid_arrays = []

        for idx, stream in enumerate(file_streams):
            if not self.processor.validate_image(stream):
                results[idx] = {"error": "Invalid image file format or corrupted file."}
                continue
            try:
                arr = self.processor.preprocess_image(stream)
                valid_indices.append(idx)
                valid_arrays.append(arr[0])
            except Exception as exc:
                results[idx] = {"error": str(exc)}

        if valid_arrays:
            all_tensor = np.stack(valid_arrays, axis=0)
            gate_results = self.object_gate.inspect_batch(all_tensor)

            produce_positions = []
            produce_arrays = []
            for pos, gate_res in enumerate(gate_results):
                orig_idx = valid_indices[pos]
                if not gate_res["is_produce"]:
                    results[orig_idx] = self._build_non_produce_response(gate_res, fruit_type=fruit_type)
                else:
                    produce_positions.append(pos)
                    produce_arrays.append(valid_arrays[pos])

            if produce_arrays:
                batch_tensor = np.stack(produce_arrays, axis=0)
                class_probs_batch, reg_preds_batch = self._forward_batch(batch_tensor, use_tta=use_tta)

                for out_i, pos in enumerate(produce_positions):
                    orig_idx = valid_indices[pos]
                    single_img = np.expand_dims(valid_arrays[pos], axis=0)
                    results[orig_idx] = self._build_response(
                        class_probs=class_probs_batch[out_i],
                        reg_pred=reg_preds_batch[out_i] if reg_preds_batch is not None else None,
                        img_array=single_img,
                        include_gradcam=include_gradcam,
                        include_shelf_life=include_shelf_life,
                        fruit_type=fruit_type,
                        gate_result=gate_results[pos],
                    )

        return results
