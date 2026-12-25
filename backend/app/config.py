import os
import secrets
from pathlib import Path

from dotenv import dotenv_values


def _signing_keys():
    # Direct WSGI startup builds Config before Flask loads dotenv. Only read
    # signing keys here so local database and model settings stay unchanged.
    backend = Path(__file__).resolve().parents[1]
    names = ('SECRET_KEY', 'JWT_SECRET_KEY')
    values = {}
    for source in (dotenv_values(backend.parent / '.env', interpolate=False),
                   dotenv_values(backend / '.env', interpolate=False), os.environ):
        for name in names:
            value = source.get(name)
            if value and value.strip():
                values[name] = value
    return tuple(values.get(name) or secrets.token_urlsafe(48) for name in names)


class Config:
    SECRET_KEY, JWT_SECRET_KEY = _signing_keys()
    SQLALCHEMY_DATABASE_URI = os.environ.get('DATABASE_URL', 'sqlite:///fruiq.db')
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    SQLALCHEMY_ENGINE_OPTIONS = {
        "pool_pre_ping": True,
        "pool_recycle": 280,  # Recycle before Neon closes idle connections
    }
    REDIS_URL = os.environ.get('REDIS_URL', 'redis://localhost:6379/0')
    MODEL_PATH = os.environ.get('MODEL_PATH', './models/trained/efficientnet_v2.keras')
    UPLOAD_FOLDER = os.environ.get('UPLOAD_FOLDER', './uploads')
    MAX_CONTENT_LENGTH = int(os.environ.get('MAX_FILE_SIZE', 64 * 1024 * 1024))
    MAX_BATCH_SIZE = int(os.environ.get('MAX_BATCH_SIZE', 50))
    ALLOWED_EXTENSIONS = {'jpg', 'jpeg', 'png', 'webp'}
    VAPID_PUBLIC_KEY = os.environ.get('VAPID_PUBLIC_KEY')
    VAPID_PRIVATE_KEY = os.environ.get('VAPID_PRIVATE_KEY')
    VAPID_SUBJECT = os.environ.get('VAPID_SUBJECT')
    CORS_ORIGINS = os.environ.get('CORS_ORIGINS', '*')


class ProductionConfig(Config):
    DEBUG = False
    TESTING = False


class DevelopmentConfig(Config):
    DEBUG = True
    TESTING = False


class TestingConfig(Config):
    SECRET_KEY = secrets.token_urlsafe(48)
    JWT_SECRET_KEY = secrets.token_urlsafe(48)
    VAPID_PUBLIC_KEY = VAPID_PRIVATE_KEY = VAPID_SUBJECT = None
    DEBUG = True
    TESTING = True
    SQLALCHEMY_DATABASE_URI = 'sqlite:///:memory:'
