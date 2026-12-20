import datetime
from flask import Blueprint, request, jsonify, current_app
from werkzeug.security import generate_password_hash, check_password_hash
import jwt
from ..database.db import db
from ..database.models import User

bp = Blueprint('auth', __name__)
MAX_REFRESH_GRACE_SECONDS = 7 * 24 * 60 * 60  # 7 days max after token expiry


def create_jwt_token(user_id, email, expires_in_minutes=120):
    secret = current_app.config.get('JWT_SECRET_KEY', 'jwt-secret-key-for-fruiq')
    now = datetime.datetime.now(datetime.timezone.utc)
    payload = {
        "sub": user_id,
        "email": email,
        "iat": now,
        "exp": now + datetime.timedelta(minutes=expires_in_minutes),
    }
    return jwt.encode(payload, secret, algorithm="HS256")


@bp.route('/register', methods=['POST'])
def register():
    data = request.get_json() or {}
    email = data.get('email', '').strip().lower()
    password = data.get('password', '')

    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400

    if len(password) < 6:
        return jsonify({"error": "Password must be at least 6 characters long"}), 400

    existing_user = User.query.filter_by(email=email).first()
    if existing_user:
        return jsonify({"error": "User with this email already exists"}), 409

    try:
        password_hash = generate_password_hash(password)
        new_user = User(email=email, password_hash=password_hash)
        db.session.add(new_user)
        db.session.commit()

        token = create_jwt_token(new_user.id, new_user.email)
        return jsonify({
            "message": "User registered successfully",
            "token": token,
            "user": {"id": new_user.id, "email": new_user.email},
        }), 201
    except Exception as exc:
        db.session.rollback()
        return jsonify({"error": f"Registration failed: {str(exc)}"}), 500


@bp.route('/login', methods=['POST'])
def login():
    data = request.get_json() or {}
    email = data.get('email', '').strip().lower()
    password = data.get('password', '')

    if not email or not password:
        return jsonify({"error": "Email and password are required"}), 400

    user = User.query.filter_by(email=email).first()
    if not user or not check_password_hash(user.password_hash, password):
        return jsonify({"error": "Invalid email or password"}), 401

    token = create_jwt_token(user.id, user.email)
    return jsonify({
        "message": "Login successful",
        "token": token,
        "user": {"id": user.id, "email": user.email},
    }), 200


@bp.route('/refresh', methods=['POST'])
def refresh():
    auth_header = request.headers.get('Authorization', '')
    token = None
    if auth_header.startswith('Bearer '):
        token = auth_header.split(' ', 1)[1]

    if not token:
        data = request.get_json() or {}
        token = data.get('token')

    if not token:
        return jsonify({"error": "Token is required for refresh"}), 400

    secret = current_app.config.get('JWT_SECRET_KEY', 'jwt-secret-key-for-fruiq')
    try:
        payload = jwt.decode(token, secret, algorithms=["HS256"], options={"verify_exp": False})
        exp = payload.get('exp')
        now_ts = datetime.datetime.now(datetime.timezone.utc).timestamp()
        if exp is None or (now_ts - float(exp)) > MAX_REFRESH_GRACE_SECONDS:
            return jsonify({"error": "Refresh window expired. Please log in again."}), 401

        new_token = create_jwt_token(payload['sub'], payload['email'])
        return jsonify({"token": new_token}), 200
    except Exception:
        return jsonify({"error": "Invalid token"}), 401
