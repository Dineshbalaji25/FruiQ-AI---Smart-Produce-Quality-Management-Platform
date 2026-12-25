import datetime
from datetime import timedelta
import json
import logging
import os
import time
from flask import Flask, jsonify
from flask_cors import CORS
from .config import Config
from .database.db import db

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
)

APP_START_TIME = time.monotonic()


def _load_evaluated_accuracy(model_path):
    """Loads verified accuracy from model_metrics.json or evaluation_report.json next to model."""
    if not model_path:
        return None
    model_dir = os.path.dirname(os.path.abspath(model_path))
    for filename in ("evaluation_report.json", "model_metrics.json"):
        candidate = os.path.join(model_dir, filename)
        if os.path.exists(candidate):
            try:
                with open(candidate, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if "accuracy" in data and data["accuracy"] is not None:
                    return float(data["accuracy"])
            except Exception:
                continue
    return None


def create_app(config_class=Config):
    app = Flask(__name__, static_folder='../dist', static_url_path='/')
    app.config.from_object(config_class)

    cors_raw = app.config.get('CORS_ORIGINS', '*')
    origins = '*' if cors_raw == '*' else [o.strip() for o in cors_raw.split(',') if o.strip()]
    CORS(app, resources={r"/api/*": {"origins": origins, "allow_headers": "*", "expose_headers": "*"}})

    db.init_app(app)

    from .database import models  # noqa: F401
    from .routes.prediction_routes import bp as prediction_bp, get_prediction_service, init_prediction_service
    from .routes.auth_routes import bp as auth_bp
    from .routes.household_routes import bp as household_bp
    from .routes.kitchen_routes import bp as kitchen_bp
    from .services.kitchen_providers import provider_settings
    from .routes.contact_routes import bp as contact_bp

    app.register_blueprint(prediction_bp, url_prefix='/api/v1')
    app.register_blueprint(auth_bp, url_prefix='/api/v1/auth')
    app.register_blueprint(household_bp, url_prefix='/api/v1/household')
    if not app.testing:
        for name, value in provider_settings().items():
            app.config.setdefault(name, value)
    app.register_blueprint(kitchen_bp, url_prefix='/api/v1/kitchen')
    app.register_blueprint(contact_bp, url_prefix='/api/v1')

    @app.cli.command('send-reminders')
    def send_reminders():
        """Dispatch opted-in reminders due at the current local time."""
        from .services.reminders import dispatch
        dispatch(datetime.datetime.now(datetime.timezone.utc))

    # Preload model at startup in production/dev so Gunicorn --preload shares weights across workers
    if not app.config.get('TESTING', False) and os.environ.get('SKIP_MODEL_PRELOAD') != '1':
        try:
            init_prediction_service(app)
        except Exception as exc:
            logging.warning("Model preload skipped/failed during create_app: %s", exc)

    @app.route('/api/v1/health', methods=['GET'])
    def health():
        service = get_prediction_service(init_if_missing=False)
        model_loaded = bool(service is not None and service.model is not None)
        return jsonify({
            "status": "healthy" if model_loaded else "degraded",
            "model_loaded": model_loaded,
            "model_input_size": list(service.target_size) if service else None,
            "version": "1.3.0",
            "uptime": int(time.monotonic() - APP_START_TIME),
        }), 200

    @app.route('/api/v1/stats', methods=['GET'])
    @app.route('/stats', methods=['GET'])
    def stats():
        from .database.models import PredictionRecord
        from sqlalchemy import func

        service = get_prediction_service(init_if_missing=False)
        model_path = (service.resolved_model_path if service else None) or app.config.get('MODEL_PATH')
        evaluated_accuracy = _load_evaluated_accuracy(model_path)

        total_predictions = db.session.query(PredictionRecord).count()
        if total_predictions == 0:
            return jsonify({
                "total_predictions": 0,
                "accuracy": evaluated_accuracy,
                "accuracy_verified": evaluated_accuracy is not None,
                "average_confidence": 0.0,
                "class_distribution": {
                    "fresh": 0,
                    "rotten": 0,
                    "formalin": 0,
                },
                "trend_data": [],
            }), 200

        fresh_count = db.session.query(PredictionRecord).filter_by(predicted_class="fresh").count()
        rotten_count = db.session.query(PredictionRecord).filter_by(predicted_class="rotten").count()
        formalin_count = db.session.query(PredictionRecord).filter_by(predicted_class="formalin").count()
        avg_conf = db.session.query(func.avg(PredictionRecord.confidence)).scalar() or 0.0

        trend_data = []
        today = datetime.datetime.now(datetime.timezone.utc).date()
        for i in range(6, -1, -1):
            day = today - timedelta(days=i)
            day_str = day.strftime("%Y-%m-%d")
            day_count = db.session.query(PredictionRecord).filter(
                func.date(PredictionRecord.timestamp) == day_str
            ).count()
            trend_data.append({
                "date": day.strftime("%b %d"),
                "scans": day_count,
            })

        return jsonify({
            "total_predictions": total_predictions,
            "accuracy": evaluated_accuracy,
            "accuracy_verified": evaluated_accuracy is not None,
            "average_confidence": round(float(avg_conf), 3),
            "class_distribution": {
                "fresh": fresh_count,
                "rotten": rotten_count,
                "formalin": formalin_count,
            },
            "trend_data": trend_data,
        }), 200

    @app.route('/sitemap.xml')
    def sitemap():
        return """<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
    <url>
        <loc>https://fruiq-ai.me/</loc>
        <priority>1.0</priority>
    </url>
    <url>
        <loc>https://fruiq-ai.me/blog</loc>
        <priority>0.8</priority>
    </url>
    <url>
        <loc>https://fruiq-ai.me/detect-rotten-fruits</loc>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://fruiq-ai.me/fruit-freshness-checker</loc>
        <priority>0.9</priority>
    </url>
    <url>
        <loc>https://fruiq-ai.me/formalin-detection-fruits</loc>
        <priority>0.9</priority>
    </url>
</urlset>""", 200, {'Content-Type': 'application/xml'}

    @app.route('/detect-rotten-fruits')
    @app.route('/fruit-freshness-checker')
    @app.route('/formalin-detection-fruits')
    @app.route('/blog')
    def seo_pages():
        from flask import send_from_directory
        return send_from_directory(app.static_folder, 'index.html')

    try:
        with app.app_context():
            db.create_all()
            logging.info("Database tables initialized.")
    except Exception as exc:
        logging.error("Failed to initialize database tables: %s", exc)

    @app.route('/', defaults={'path': ''})
    @app.route('/<path:path>')
    def serve(path):
        from flask import send_from_directory
        if path != "" and os.path.exists(os.path.join(app.static_folder, path)):
            return send_from_directory(app.static_folder, path)
        return send_from_directory(app.static_folder, 'index.html')

    return app
