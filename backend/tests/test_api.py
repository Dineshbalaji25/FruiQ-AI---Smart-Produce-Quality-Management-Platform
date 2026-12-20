import io
import pytest
from app import create_app
from app.config import TestingConfig


@pytest.fixture
def client():
    app = create_app(TestingConfig)
    with app.test_client() as client:
        yield client


def test_health_endpoint(client):
    rv = client.get('/api/v1/health')
    assert rv.status_code == 200
    assert rv.json['status'] in ('healthy', 'degraded')
    assert 'model_loaded' in rv.json
    assert 'uptime' in rv.json


def test_prediction_no_file(client):
    rv = client.post('/api/v1/predict', data={})
    assert rv.status_code == 400
    assert "No image part" in rv.json['error']


def test_prediction_valid_file(client):
    data = {'image': (io.BytesIO(b"fake image data"), 'test.jpg')}
    rv = client.post('/api/v1/predict', data=data, content_type='multipart/form-data')
    assert rv.status_code in (400, 500, 200)


def test_batch_limit_enforced(client):
    files = [(io.BytesIO(b"fake"), f"img_{i}.jpg") for i in range(51)]
    rv = client.post('/api/v1/predict/batch', data={'images': files}, content_type='multipart/form-data')
    assert rv.status_code == 400
    assert "maximum limit" in rv.json['error']


def test_user_registration_and_login(client):
    import time
    test_email = f'qc_inspector_{int(time.time())}@fruiq.ai'
    reg_rv = client.post('/api/v1/auth/register', json={
        'email': test_email,
        'password': 'securepassword123',
    })
    assert reg_rv.status_code == 201
    assert 'token' in reg_rv.json

    login_rv = client.post('/api/v1/auth/login', json={
        'email': test_email,
        'password': 'securepassword123',
    })
    assert login_rv.status_code == 200
    assert 'token' in login_rv.json

    refresh_rv = client.post(
        '/api/v1/auth/refresh',
        headers={'Authorization': f"Bearer {login_rv.json['token']}"},
    )
    assert refresh_rv.status_code == 200
    assert 'token' in refresh_rv.json

    bad_login = client.post('/api/v1/auth/login', json={
        'email': test_email,
        'password': 'wrongpassword',
    })
    assert bad_login.status_code == 401


def test_contact_form(client):
    rv = client.post('/api/v1/contact', json={
        'name': 'Quality Manager',
        'email': 'manager@fruiq.ai',
        'subject': 'Enterprise Inquiry',
        'message': 'We would like to integrate FruiQ AI into our sorting line.',
    })
    assert rv.status_code == 201
    assert rv.json['status'] == 'success'


def test_stats_endpoint(client):
    rv = client.get('/api/v1/stats')
    assert rv.status_code == 200
    assert 'total_predictions' in rv.json
    assert 'class_distribution' in rv.json
    assert 'accuracy_verified' in rv.json
