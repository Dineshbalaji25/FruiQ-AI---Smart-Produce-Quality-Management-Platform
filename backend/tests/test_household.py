from datetime import datetime, timezone
from unittest.mock import Mock

import pytest
from app import create_app
from app.config import TestingConfig
from app.database.db import db
from app.database.models import User
from app.routes.auth_routes import create_jwt_token

URL = '/api/v1/household'
ITEM = dict(id='a', name='Banana', quantity=3, checkOn='2026-12-20')
DATA = dict(items=[ITEM], shopping=[dict(id='b', name='Curd', quantity=1)], history=[])


@pytest.fixture
def client():
    app = create_app(TestingConfig)
    with app.app_context():
        for name in ('owner', 'guest', 'stranger'):
            db.session.add(User(id=name, email=name+'@example.org', password_hash='unused'))
        db.session.commit()
        yield app.test_client()


def auth(name='owner', minutes=120):
    token = create_jwt_token(name, name+'@example.org', minutes)
    return {'Authorization': 'Bearer ' + token}


def create(client):
    response = client.post(URL, headers=auth(), json={'data': DATA})
    assert response.status_code == 201
    return response.json


def join(client):
    code = client.post(URL+'/invite', headers=auth()).json['code']
    response = client.post(URL+'/join', headers=auth('guest'), json={'code': code})
    assert response.status_code == 200
    return code


def test_requires_valid_account_and_membership(client):
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers=auth('guest', -2)).status_code == 401
    assert client.get(URL, headers=auth('gone')).status_code == 401
    house = create(client)
    assert house['data'] == DATA
    assert house['owner'] is True
    assert client.get(URL, headers=auth('stranger')).json is None
    assert client.put(URL, headers=auth('stranger'), json=house).status_code == 403
    assert client.post(URL, headers=auth(), json={'data': DATA}).status_code == 409


def test_one_time_invitation_and_removal(client):
    create(client)
    code = join(client)
    guest = client.get(URL, headers=auth('guest')).json
    assert guest['owner'] is False
    assert guest['data'] == DATA
    assert client.post(URL+'/join', headers=auth('stranger'), json={'code': code}).status_code == 400
    assert client.post(URL+'/invite', headers=auth('guest')).status_code == 403
    assert client.delete(URL+'/members/owner', headers=auth('guest')).status_code == 403
    assert client.delete(URL+'/members/guest', headers=auth()).status_code == 200
    assert client.get(URL, headers=auth('guest')).json is None
    assert client.put(URL, headers=auth('guest'), json=guest).status_code == 403


def test_expired_and_revoked_invitations(client, monkeypatch):
    create(client)
    code = client.post(URL+'/invite', headers=auth()).json['code']
    assert client.delete(URL+'/invite', headers=auth()).status_code == 204
    assert client.post(URL+'/join', headers=auth('guest'), json={'code': code}).status_code == 400
    next_code = client.post(URL+'/invite', headers=auth()).json['code']
    monkeypatch.setattr('app.routes.household_routes.now_seconds', lambda: 9999999999)
    assert client.post(URL+'/join', headers=auth('guest'), json={'code': next_code}).status_code == 400


def test_shared_updates_conflicts_and_leave(client):
    house = create(client)
    join(client)
    outcome = dict(ITEM, kind='saved', paise=1200, date='2026-12-20')
    changed = dict(items=[], shopping=[], history=[outcome])
    saved = client.put(URL, headers=auth('guest'), json={**house, 'data': changed})
    assert saved.status_code == 200
    assert saved.json['version'] == house['version'] + 1
    assert client.put(URL, headers=auth(), json=house).status_code == 409
    assert client.get(URL, headers=auth()).json['data'] == changed
    assert client.post(URL+'/leave', headers=auth('guest')).status_code == 204
    assert client.get(URL, headers=auth('guest')).json is None


def test_invalid_snapshots_are_rejected_without_altering_lists(client):
    house = create(client)
    for bad in [None, {}, dict(DATA, items=[ITEM, ITEM]), dict(DATA, shopping=[{'name': 'Tea'}]),
                dict(DATA, items=[dict(ITEM, quantity=True)]), dict(DATA, items=[dict(ITEM, checkOn='2026-02-31')]),
                dict(DATA, history=[dict(ITEM, kind='used', date='2026-12-01', paise=99)])]:
        assert client.put(URL, headers=auth(), json={**house, 'data': bad}).status_code == 400
    assert client.get(URL, headers=auth()).json['data'] == DATA


@pytest.fixture
def push(client):
    client.application.config.update(VAPID_PUBLIC_KEY='public', VAPID_PRIVATE_KEY='private',
                                     VAPID_SUBJECT='mailto:admin@example.org')
    create(client)
    join(client)
    return dict(time='09:30', zone='Asia/Kolkata', subscription={
        'endpoint': 'https://fcm.googleapis.com/fcm/send/test',
        'keys': {'p256dh': 'B' * 87, 'auth': 'C' * 22},
    })


def test_background_notifications_require_opt_in_and_valid_config(client):
    create(client)
    assert not client.get(URL, headers=auth()).json['pushPublicKey']
    assert client.put(URL+'/reminder', headers=auth(), json={}).status_code == 503


def test_rejects_invalid_push_subscriptions(client, push):
    for invalid in [dict(push, time='26:80'), dict(push, zone='Unknown'),
                    dict(push, subscription=dict(push['subscription'], endpoint='https://example.org/push'))]:
        assert client.put(URL+'/reminder', headers=auth(), json=invalid).status_code == 400
    assert client.put(URL+'/reminder', headers=auth('stranger'), json=push).status_code == 403


def test_push_timezone_daily_deduplication_and_revocation(client, push):
    from app.services.reminders import dispatch
    response = client.put(URL+'/reminder', headers=auth('guest'), json=push)
    assert response.status_code == 200
    assert response.json['pushTime'] == '09:30'
    assert 'endpoint' not in response.get_data(as_text=True)
    assert client.get(URL, headers=auth()).json['pushTime'] is None
    send = Mock(return_value=201)
    for day, hour in [(19, 6), (20, 3), (20, 4), (20, 6)]:
        dispatch(datetime(2026, 12, day, hour, tzinfo=timezone.utc), send)
    assert send.call_count == 1
    client.delete(URL+'/members/guest', headers=auth())
    dispatch(datetime(2026, 12, 21, 4, tzinfo=timezone.utc), send)
    assert send.call_count == 1


def test_expired_subscriptions_and_turning_off(client, push):
    from app.services.reminders import dispatch
    client.put(URL+'/reminder', headers=auth(), json=push)
    dispatch(datetime(2026, 12, 20, 4, tzinfo=timezone.utc), Mock(return_value=410))
    assert client.get(URL, headers=auth()).json['pushTime'] is None
    client.put(URL+'/reminder', headers=auth(), json=push)
    response = client.delete(URL+'/reminder', headers=auth())
    assert response.json['pushTime'] is None
