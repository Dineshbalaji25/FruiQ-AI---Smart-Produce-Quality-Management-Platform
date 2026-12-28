import json
from unittest.mock import Mock

import pytest
import requests

from app import create_app
from app.config import TestingConfig
from app.services.kitchen_providers import provider_settings

ROOT = '/api/v1/kitchen/'


@pytest.fixture
def client():
    return create_app(TestingConfig).test_client()


@pytest.fixture
def network(monkeypatch):
    mock = Mock()
    monkeypatch.setattr(requests, 'request', mock)
    return mock


def reply(data, status=200):
    return Mock(status_code=status, json=lambda: data)


def test_dotenv_alias_and_environment_precedence(tmp_path, monkeypatch):
    for key in ('GEMINI_API_KEY', 'GOOGLE_GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GROQ_API_KEY', 'GROQ', 'GROQ_KEY'):
        monkeypatch.delenv(key, raising=False)
    (tmp_path / 'backend').mkdir()
    (tmp_path / '.env').write_text('GEMINI_API_KEY=root\nGROQ_API_KEY=abc\nSECRET_KEY=do-not-load')
    (tmp_path / 'backend' / '.env').write_text('GOOGLE_GEMINI_API_KEY=local')
    assert provider_settings(tmp_path)['GEMINI_API_KEY'] == 'local'
    monkeypatch.setenv('GEMINI_API_KEY', 'environment')
    config = provider_settings(tmp_path)
    assert config['GEMINI_API_KEY'] == 'environment'
    assert config['GROQ_API_KEY'] == 'abc'
    assert 'SECRET_KEY' not in config


def test_project_key_spellings(tmp_path, monkeypatch):
    monkeypatch.setattr('app.services.kitchen_providers.os.environ', {})
    (tmp_path / '.env').write_text('Groq=g\nUSDA_Nutrition=u\nweather_API=w')
    assert provider_settings(tmp_path) == {
        'GROQ_API_KEY': 'g', 'USDA_API_KEY': 'u', 'OPENWEATHER_API_KEY': 'w'}


def test_unconfigured_and_invalid_requests_stay_local(client, network):
    for endpoint, payload in [('recipe', {'ingredients':['Banana']}), ('weather', {'city':'Delhi'}),
                              ('nutrition', {'food':'Apple'})]:
        assert client.post(ROOT+endpoint, json=payload).status_code == 503
        assert client.post(ROOT+endpoint, json={}).status_code == 400
    assert client.post(ROOT+'recipe', json={'ingredients':['apple', {'private':1}]}).status_code == 400
    assert client.post(ROOT+'recipe', json={'ingredients':['x@y.org']}).status_code == 400
    network.assert_not_called()


def test_gemini_sends_only_selected_names_and_handles_fallback(client, network):
    client.application.config.update(GEMINI_API_KEY='gemini-test', GROQ_API_KEY='groq-test')
    recipe = dict(name='Mango lassi', minutes=5, ingredients=['Mango', 'Curd'], steps=['Blend.'])
    network.side_effect = [
        reply({'candidates':[{'content':{'parts':[{'text':json.dumps(recipe)}]}}]}),
        reply({}, 429), reply({'choices':[{'message':{'content':json.dumps(recipe)}}]}),
    ]
    payload = dict(ingredients=['Mango'], language='English', email='secret@example.org', receipt='private-bill')
    response = client.post(ROOT+'recipe', json=payload)
    assert response.json == {**recipe, 'provider': 'Gemini'}
    sent = network.call_args.kwargs
    assert 'Mango' in str(sent['json']) and 'private-bill' not in str(sent) and 'secret@example.org' not in str(sent)
    assert sent['headers']['x-goog-api-key'] == 'gemini-test'
    assert client.post(ROOT+'recipe', json=dict(ingredients=['Curd'])).json['provider'] == 'Groq'
    assert network.call_args.kwargs['headers']['Authorization'] == 'Bearer groq-test'
    assert network.call_args.kwargs['json']['model'] == 'openai/gpt-oss-20b'


def test_recipe_query_search(client, network):
    client.application.config.update(GEMINI_API_KEY='gemini-test')
    recipe = dict(name='Paneer butter masala', minutes=30, ingredients=['Paneer', 'Tomato', 'Butter'], steps=['Simmer.'])
    network.return_value = reply({'candidates':[{'content':{'parts':[{'text':json.dumps(recipe)}]}}]})
    response = client.post(ROOT+'recipe', json={'query': 'Paneer butter masala', 'language': 'English'})
    assert response.status_code == 200
    assert response.json == {**recipe, 'provider': 'Gemini'}
    assert 'Paneer butter masala' in str(network.call_args.kwargs['json'])
    assert client.post(ROOT+'recipe', json={'query': 'x@y.org'}).status_code == 400
    assert client.post(ROOT+'recipe', json={'query': '   '}).status_code == 400


def test_malformed_recipe_and_provider_errors_do_not_leak_keys(client, network):
    client.application.config.update(GROQ_API_KEY='test-private')
    network.return_value = reply({'choices':[{'message':{'content':'{"name":"Bad recipe"}'}}]})
    assert client.post(ROOT+'recipe', json=dict(ingredients=['Pear'])).status_code == 502
    network.side_effect = requests.Timeout('test-private')
    response = client.post(ROOT+'recipe', json=dict(ingredients=['Orange']))
    assert response.status_code == 502
    assert 'test-private' not in response.text


def test_nutrition_cache_and_macro_units(client, network):
    client.application.config.update(USDA_API_KEY='fdc-test')
    network.return_value = reply({'foods':[{'fdcId':123,'description':'Bananas, raw',
        'foodNutrients':[{'nutrientId':1008,'value':89,'unitName':'KCAL'},
                         {'nutrientId':1003,'value':1.1,'unitName':'G'},
                         {'nutrientId':1004,'value':0,'unitName':'G'},
                         {'nutrientId':1062,'value':372,'unitName':'kJ'}]}]})
    result = client.post(ROOT+'nutrition', json={'food':'Banana'}).json
    assert result['foods'][0] == dict(description='Bananas, raw', fdcId=123, kcal=89, protein=1.1, fat=0, carbs=None)
    assert client.post(ROOT+'nutrition', json={'food':' banana '}).json == result
    assert network.call_count == 1
    assert network.call_args.kwargs['headers']['X-Api-Key'] == 'fdc-test'


def test_weather_coordinates_lookup_and_validation(client, network):
    client.application.config.update(OPENWEATHER_API_KEY='test')
    network.return_value = reply({'name': 'Baner', 'main': {'temp': 26.5, 'humidity': 70}, 'sys': {'country': 'IN'}})
    response = client.post(ROOT+'weather', json={'lat': 18.55901, 'lon': 73.78681})
    assert response.status_code == 200
    assert response.json['city'] == 'Baner'
    assert network.call_args.kwargs['params']['lat'] == 18.559
    assert network.call_args.kwargs['params']['lon'] == 73.787
    assert client.post(ROOT+'weather', json={'lat': 18.5594, 'lon': 73.7869}).status_code == 200
    assert network.call_count == 1
    assert client.post(ROOT+'weather', json={'lat': 99, 'lon': 73}).status_code == 400
    assert client.post(ROOT+'weather', json={'lat': 18.5}).status_code == 400


def test_weather_limits_and_no_secret_in_output(client, network):
    client.application.config.update(OPENWEATHER_API_KEY='private', KITCHEN_LOOKUP_LIMIT=1)
    network.return_value = reply({'name':'Delhi','main':{'temp':27.2, 'humidity':78}, 'sys':{'country':'IN'}})
    response = client.post(ROOT+'weather', json={'city':'Delhi'})
    assert response.json.items() >= dict(city='Delhi', country='IN', celsius=27.2, humidity=78).items()
    assert response.json['forecast'] is None
    assert network.call_args.kwargs['params']['units'] == 'metric'
    assert client.post(ROOT+'weather', json={'city':'Mumbai'}).status_code == 429
    assert network.call_count == 1


def test_bad_city_and_malformed_providers_give_safe_errors(client, network):
    client.application.config.update(OPENWEATHER_API_KEY='test', USDA_API_KEY='test')
    network.side_effect = [
        reply({'message': 'private'}, 404),
        reply({'name': ['bad'], 'sys': 'unexpected', 'main': {'humidity': 23, 'temp': 30}}),
        reply({'foods': 123}),
    ]
    bad_city = client.post(ROOT+'weather', json={'city':'Unknown'})
    assert bad_city.status_code == 404 and 'private' not in bad_city.text
    assert client.post(ROOT+'weather', json={'city':'Pune'}).status_code == 502
    assert client.post(ROOT+'nutrition', json={'food':'Tomato'}).status_code == 502


def test_home_weather_uses_city_coordinates_and_caches_both_calls(client, network):
    client.application.config.update(OPENWEATHER_API_KEY='test')
    network.side_effect = [
        reply(dict(name='Pune', main={'temp': 28, 'feels_like': 31, 'humidity': 80},
                   weather=[{'id': 801, 'description': 'few clouds', 'icon': '02d'}],
                   wind={'speed': 2.5}, sys={'country': 'IN'}, timezone=19800,
                   coord={'lat': 18.52, 'lon': 73.85})),
        reply({'list': [
            {'dt': 20000, 'pop': 0, 'weather': [{'id': 800}]},
            {'dt': 30800, 'pop': .74, 'weather': [{'id': 500}], 'rain': {'3h': 1.5}},
            {'dt': 41600, 'pop': .98, 'weather': [{'id': 600}]},
        ]}),
    ]
    result = client.post(ROOT+'weather', json={'city':'Pune, IN'}).json
    assert result['condition'] == 'few clouds' and result['icon'] == '02d'
    assert result['feelsLike'] == 31 and result['windKph'] == 9
    assert result['timezone'] == 19800
    assert result['forecast'] == [
        {'end':20000, 'rain':False, 'chance':0},
        {'end':30800, 'rain':True, 'chance':74},
        {'end':41600, 'rain':False, 'chance':98},
    ]
    assert network.call_args.args[1].endswith('/forecast')
    assert network.call_args.kwargs['params']['lat'] == 18.52
    assert network.call_args.kwargs['params']['lon'] == 73.85
    assert client.post(ROOT+'weather', json={'city':'pune, in'}).json == result
    assert network.call_count == 2


@pytest.mark.parametrize('bad_forecast', [reply({}, 429), reply({'list':[{}]}), requests.Timeout()])
def test_forecast_failure_preserves_current_weather(client, network, bad_forecast):
    client.application.config.update(OPENWEATHER_API_KEY='test')
    network.side_effect = [reply({'main':{'temp':30,'humidity':60}, 'timezone':0,
                                  'coord':{'lat':0,'lon':0}, 'weather':[{'id':501}]}), bad_forecast]
    result = client.post(ROOT+'weather', json={'city':'Accra'}).json
    assert result['celsius'] == 30 and result['raining']
    assert result['forecast'] is None
    assert network.call_count == 2
