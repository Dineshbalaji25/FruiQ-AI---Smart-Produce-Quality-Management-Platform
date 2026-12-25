"""One optional shared kitchen per account. Local kitchens never call this API."""
import hashlib
import secrets
from datetime import date
from time import time

import jwt
from flask import Blueprint, current_app, g, jsonify, request
from sqlalchemy.exc import IntegrityError

from ..database.db import db
from ..database.models import Household, Membership, Reminder, User
from ..services.reminders import public_key, valid_preference

bp = Blueprint('household', __name__)


def now_seconds():
    return int(time())


def error(message, status):
    return jsonify(error=message), status


def payload():
    body = request.get_json(silent=True)
    return body if isinstance(body, dict) else {}


@bp.before_request
def authenticate():
    token = request.headers.get('Authorization', '').removeprefix('Bearer ')
    try:
        claims = jwt.decode(token, current_app.config['JWT_SECRET_KEY'], algorithms=['HS256'],
                            options={'require': ['sub', 'exp']})
        g.user = db.session.get(User, claims['sub'])
    except jwt.InvalidTokenError:
        g.user = None
    if not g.user:
        return error('Please sign in again.', 401)
    g.member = db.session.get(Membership, g.user.id)
    g.house = db.session.get(Household, g.member.household_id) if g.member else None


@bp.after_request
def private(response):
    response.headers['Cache-Control'] = 'no-store'
    return response


@bp.errorhandler(IntegrityError)
def conflict(_exc):
    db.session.rollback()
    return error('Membership changed. Please refresh.', 409)


def snapshot(house):
    if not house:
        return jsonify(None)
    owner = house.owner_id == g.user.id
    members = db.session.query(User.id, User.email).join(Membership).filter(
        Membership.household_id == house.id).all()
    reminder = db.session.get(Reminder, g.user.id)
    return jsonify(id=house.id, version=house.version, owner=owner, data=house.data,
                   pushPublicKey=public_key(), pushTime=reminder.time if reminder else None,
                   members=[dict(id=uid, email=email, owner=uid == house.owner_id)
                            for uid, email in members],
                   inviteActive=bool(owner and house.expires_at and house.expires_at > now_seconds()))


def valid_date(value):
    if not isinstance(value, str) or len(value) != 10:
        return False
    try:
        return date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False


def valid_data(data):
    if not isinstance(data, dict) or set(data) != {'items', 'shopping', 'history'}:
        return False
    ids = set()
    for group, records in data.items():
        if not isinstance(records, list) or len(records) > (10000 if group == 'history' else 500):
            return False
        keys = {'id', 'name', 'quantity'}
        if group != 'shopping':
            keys.add('checkOn')
        if group == 'history':
            keys.update(('date', 'kind', 'paise'))
        for row in records:
            if not isinstance(row, dict) or set(row) != keys:
                return False
            for key, length in [('id', 100), ('name', 60)]:
                value = row[key]
                if not isinstance(value, str) or not value.strip() or len(value) > length:
                    return False
            if type(row['quantity']) is not int or not 1 <= row['quantity'] <= 9007199254740991:
                return False
            if row.get('checkOn', '') != '' and not valid_date(row['checkOn']):
                return False
            if group == 'history':
                if row['kind'] not in ('saved', 'used', 'discarded') or not valid_date(row['date']):
                    return False
                if type(row['paise']) is not int or not 0 <= row['paise'] < 10**9:
                    return False
                if row['kind'] != 'saved' and row['paise']:
                    return False
            elif row['id'] in ids:
                return False
            else:
                ids.add(row['id'])
    return True


@bp.get('')
def read():
    return snapshot(g.house)


@bp.post('')
def create():
    if g.member:
        return error('Already in a household.', 409)
    data = payload().get('data')
    if not valid_data(data):
        return error('Check the kitchen entries and quantities.', 400)
    house = Household(owner_id=g.user.id, data=data)
    db.session.add(house)
    db.session.flush()
    db.session.add(Membership(user_id=g.user.id, household_id=house.id))
    db.session.commit()
    return snapshot(house), 201


@bp.put('')
def save():
    body = payload()
    if not g.house or body.get('id') != g.house.id:
        return error('This kitchen is no longer shared with you.', 403)
    version = body.get('version')
    if type(version) is not int or not valid_data(body.get('data')):
        return error('Check the kitchen entries and quantities.', 400)
    # Compare and update in one statement, including membership at write time.
    member = db.session.query(Membership).filter_by(user_id=g.user.id, household_id=g.house.id).exists()
    updated = Household.query.filter(Household.id == g.house.id, Household.version == version, member).update(
        {'version': version + 1, 'data': body['data']}, synchronize_session=False)
    if not updated:
        db.session.rollback()
        return error('Someone updated the kitchen. Review the new list and try again.', 409)
    db.session.commit()
    return snapshot(g.house)


def is_owner():
    return g.house and g.house.owner_id == g.user.id


@bp.route('/invite', methods=['POST', 'DELETE'])
def invite():
    if not is_owner():
        return error('Only the owner can manage invitations.', 403)
    if request.method == 'DELETE':
        g.house.invitation_hash = g.house.expires_at = None
        db.session.commit()
        return '', 204
    code = secrets.token_urlsafe(24)
    g.house.invitation_hash = hashlib.sha256(code.encode()).hexdigest()
    g.house.expires_at = now_seconds() + 86400
    db.session.commit()
    return jsonify(code=code)


@bp.post('/join')
def join():
    if g.member:
        return error('Already in a household.', 409)
    code = payload().get('code')
    if not isinstance(code, str) or not code.strip():
        return error('Enter an invite code.', 400)
    digest = hashlib.sha256(code.strip().encode()).hexdigest()
    query = Household.query.filter(Household.invitation_hash == digest, Household.expires_at > now_seconds())
    house = query.first()
    if not house or not query.update({'invitation_hash': None, 'expires_at': None}, synchronize_session=False):
        db.session.rollback()
        return error('This invitation is invalid, expired or already used.', 400)
    db.session.add(Membership(user_id=g.user.id, household_id=house.id))
    db.session.commit()
    return snapshot(house)


@bp.delete('/members/<user_id>')
def remove(user_id):
    if not is_owner() or user_id == g.user.id:
        return error('Only the owner can remove other members.', 403)
    Membership.query.filter_by(user_id=user_id, household_id=g.house.id).delete()
    Reminder.query.filter_by(user_id=user_id, household_id=g.house.id).delete()
    db.session.commit()
    return snapshot(g.house)


@bp.post('/leave')
def leave():
    if not g.member or is_owner():
        return error('Only invited members can leave.', 403)
    db.session.delete(g.member)
    Reminder.query.filter_by(user_id=g.user.id).delete()
    db.session.commit()
    return '', 204


@bp.route('/reminder', methods=['PUT', 'DELETE'])
def reminder():
    if not g.house:
        return error('A shared kitchen is required.', 403)
    if request.method == 'DELETE':
        Reminder.query.filter_by(user_id=g.user.id).delete()
    else:
        if not public_key():
            return error('Background notifications are unavailable.', 503)
        body = payload()
        if not valid_preference(body):
            return error('Check the reminder time, time zone and browser support.', 400)
        previous = db.session.get(Reminder, g.user.id)
        subscription = body['subscription']
        db.session.merge(Reminder(
            user_id=g.user.id, household_id=g.house.id, time=body['time'], zone=body['zone'],
            last_sent=previous.last_sent if previous else '',
            subscription={'endpoint': subscription['endpoint'], 'keys': subscription['keys']},
        ))
    db.session.commit()
    return snapshot(g.house)
