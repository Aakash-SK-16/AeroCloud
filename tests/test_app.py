from main import app


def test_home():
    client = app.test_client()
    response = client.get('/')
    assert response.status_code == 200
    assert b'Cloud Application' in response.data


def test_health():
    client = app.test_client()
    response = client.get('/api/health')
    assert response.status_code == 200
    assert response.get_json()['status'] == 'healthy'


def test_echo():
    client = app.test_client()
    response = client.post('/api/echo', json={'message': 'hello cloud'})
    assert response.status_code == 200
    assert response.get_json()['message'] == 'hello cloud'
