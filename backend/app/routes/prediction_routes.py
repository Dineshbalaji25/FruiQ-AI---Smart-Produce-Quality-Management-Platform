import logging
from flask import Blueprint, request, jsonify, current_app
from ..services.prediction_service import PredictionService
from ..database.db import db
from ..database.models import PredictionRecord

logger = logging.getLogger(__name__)
bp = Blueprint('prediction', __name__)

prediction_service = None


def init_prediction_service(app):
    """Preloads the PredictionService during app startup so workers share preloaded weights."""
    global prediction_service
    if prediction_service is None:
        model_path = app.config.get('MODEL_PATH')
        prediction_service = PredictionService(model_path=model_path)
    return prediction_service


def get_prediction_service(init_if_missing=True):
    global prediction_service
    if prediction_service is None and init_if_missing:
        model_path = current_app.config.get('MODEL_PATH')
        prediction_service = PredictionService(model_path=model_path)
    return prediction_service


def allowed_file(filename):
    extensions = current_app.config.get('ALLOWED_EXTENSIONS')
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in extensions


@bp.route('/predict', methods=['POST'])
def predict():
    if 'image' not in request.files:
        return jsonify({"error": "No image part in the request"}), 400

    file = request.files['image']
    if file.filename == '':
        return jsonify({"error": "No selected file"}), 400

    if file and allowed_file(file.filename):
        include_gradcam = request.form.get('include_gradcam', 'false').lower() == 'true'
        include_shelf_life = request.form.get('include_shelf_life', 'false').lower() == 'true'
        fruit_type = request.form.get('fruit_type', 'apple')

        try:
            service = get_prediction_service()
            result = service.predict(
                file,
                include_gradcam=include_gradcam,
                include_shelf_life=include_shelf_life,
                fruit_type=fruit_type,
            )

            if result.get('is_produce', True):
                record = PredictionRecord(
                    fruit_type=fruit_type,
                    predicted_class=result['prediction']['class'],
                    confidence=result['prediction']['confidence'],
                    freshness_score=int(result['prediction']['freshness_score']),
                    formalin_detected=result['safety']['formalin_detected'],
                    model_version=result['metadata']['model_version'],
                )
                db.session.add(record)
                db.session.commit()

            return jsonify(result), 200
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        except Exception as exc:
            db.session.rollback()
            logger.error("Prediction failed: %s", exc, exc_info=True)
            return jsonify({"error": f"Prediction failed: {str(exc)}"}), 500

    return jsonify({"error": "File type not allowed"}), 400


@bp.route('/predict/batch', methods=['POST'])
def predict_batch():
    if 'images' not in request.files:
        return jsonify({"error": "No images part in the request"}), 400

    files = request.files.getlist('images')
    if not files or files[0].filename == '':
        return jsonify({"error": "No selected files"}), 400

    max_batch = current_app.config.get('MAX_BATCH_SIZE', 50)
    if len(files) > max_batch:
        return jsonify({"error": f"Batch exceeds maximum limit of {max_batch} images."}), 400

    include_gradcam = request.form.get('include_gradcam', 'false').lower() == 'true'
    include_shelf_life = request.form.get('include_shelf_life', 'false').lower() == 'true'
    fruit_type = request.form.get('fruit_type', 'apple')

    service = get_prediction_service()

    valid_files = []
    valid_indices = []
    results = [None] * len(files)

    for idx, file in enumerate(files):
        if file and allowed_file(file.filename):
            valid_files.append(file)
            valid_indices.append(idx)
        else:
            results[idx] = {"filename": file.filename if file else "unknown", "error": "Invalid file format"}

    if valid_files:
        try:
            batch_preds = service.predict_batch(
                valid_files,
                include_gradcam=include_gradcam,
                include_shelf_life=include_shelf_life,
                fruit_type=fruit_type,
            )
            for orig_idx, file_obj, pred in zip(valid_indices, valid_files, batch_preds):
                if "error" in pred:
                    results[orig_idx] = {"filename": file_obj.filename, "error": pred["error"]}
                else:
                    if pred.get('is_produce', True):
                        record = PredictionRecord(
                            fruit_type=fruit_type,
                            predicted_class=pred['prediction']['class'],
                            confidence=pred['prediction']['confidence'],
                            freshness_score=int(pred['prediction']['freshness_score']),
                            formalin_detected=pred['safety']['formalin_detected'],
                            model_version=pred['metadata']['model_version'],
                        )
                        db.session.add(record)
                    results[orig_idx] = {"filename": file_obj.filename, **pred}
            db.session.commit()
        except Exception as exc:
            db.session.rollback()
            logger.error("Batch prediction failed: %s", exc, exc_info=True)
            return jsonify({"error": f"Batch prediction failed: {str(exc)}"}), 500

    return jsonify(results), 200
