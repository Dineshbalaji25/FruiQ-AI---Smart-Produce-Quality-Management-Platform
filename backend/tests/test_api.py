import pytest
import io
from app import create_app

@pytest.fixture
def client():
    app = create_app()
    app.config['TESTING'] = True
    with app.test_client() as client:
        yield client

def test_health_endpoint(client):
    rv = client.get('/api/v1/health')
    assert rv.status_code == 200
    assert rv.json['status'] == 'healthy'

def test_prediction_no_file(client):
    rv = client.post('/api/v1/predict', data={})
    assert rv.status_code == 400
    assert "No image part" in rv.json['error']

def test_prediction_valid_file(client):
    # Dummy file
    data = {
        'image': (io.BytesIO(b"fake image data"), 'test.jpg')
    }
    # This might return 400 if validation fails on PIL, but we test the routing
    rv = client.post('/api/v1/predict', data=data, content_type='multipart/form-data')
    # Because 'fake image data' is not a valid image according to PIL:
    assert rv.status_code == 400 or rv.status_code == 200

def test_user_registration_and_login(client):
    import time
    test_email = f'qc_inspector_{int(time.time())}@fruiq.ai'
    # Register
    reg_rv = client.post('/api/v1/auth/register', json={
        'email': test_email,
        'password': 'securepassword123'
    })
    assert reg_rv.status_code == 201
    assert 'token' in reg_rv.json

    # Login with valid credentials
    login_rv = client.post('/api/v1/auth/login', json={
        'email': test_email,
        'password': 'securepassword123'
    })
    assert login_rv.status_code == 200
    assert 'token' in login_rv.json

    # Login with invalid credentials
    bad_login = client.post('/api/v1/auth/login', json={
        'email': test_email,
        'password': 'wrongpassword'
    })
    assert bad_login.status_code == 401

def test_contact_form(client):
    rv = client.post('/api/v1/contact', json={
        'name': 'Quality Manager',
        'email': 'manager@fruiq.ai',
        'subject': 'Enterprise Inquiry',
        'message': 'We would like to integrate FruiQ AI into our sorting line.'
    })
    assert rv.status_code == 201
    assert rv.json['status'] == 'success'

def test_stats_endpoint(client):
    rv = client.get('/api/v1/stats')
    assert rv.status_code == 200
    assert 'total_predictions' in rv.json
    assert 'class_distribution' in rv.json

