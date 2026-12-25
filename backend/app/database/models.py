import uuid
from datetime import datetime
from .db import db

class User(db.Model):
    __tablename__ = 'users'
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    email = db.Column(db.String(255), unique=True, nullable=False)
    password_hash = db.Column(db.String(255), nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

class PredictionRecord(db.Model):
    __tablename__ = 'predictions'
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    fruit_type = db.Column(db.String(50), nullable=True)
    predicted_class = db.Column(db.String(50), nullable=False)
    confidence = db.Column(db.Float, nullable=False)
    freshness_score = db.Column(db.Integer, nullable=False)
    formalin_detected = db.Column(db.Boolean, default=False)
    timestamp = db.Column(db.DateTime, default=datetime.utcnow)
    model_version = db.Column(db.String(20), nullable=False)

class ContactMessage(db.Model):
    __tablename__ = 'contact_messages'
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(255), nullable=False)
    subject = db.Column(db.String(255), nullable=False)
    message = db.Column(db.Text, nullable=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)


class Household(db.Model):
    __tablename__ = 'households'
    id = db.Column(db.String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    owner_id = db.Column(db.String(36), db.ForeignKey('users.id'), nullable=False)
    version = db.Column(db.Integer, nullable=False, default=1)
    data = db.Column(db.JSON, nullable=False)
    invitation_hash = db.Column(db.String(64), unique=True)
    expires_at = db.Column(db.BigInteger)


class Membership(db.Model):
    __tablename__ = 'household_members'
    user_id = db.Column(db.String(36), db.ForeignKey('users.id'), primary_key=True)
    household_id = db.Column(db.String(36), db.ForeignKey('households.id'), nullable=False, index=True)


class Reminder(db.Model):
    __tablename__ = 'household_reminders'
    user_id = db.Column(db.String(36), db.ForeignKey('users.id'), primary_key=True)
    household_id = db.Column(db.String(36), db.ForeignKey('households.id'), nullable=False)
    subscription = db.Column(db.JSON, nullable=False)
    zone = db.Column(db.String(80), nullable=False)
    time = db.Column(db.String(5), nullable=False)
    last_sent = db.Column(db.String(10), nullable=False, default='')
