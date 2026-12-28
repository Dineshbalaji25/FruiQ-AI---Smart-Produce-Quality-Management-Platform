from collections import Counter, OrderedDict
from threading import Lock
from time import monotonic

from math import isfinite

from flask import Blueprint, current_app, jsonify, request

from ..services.kitchen_providers import ProviderError, generate_recipe, nutrition, valid_query, weather
from ..services.receipts import MAX_BYTES, ReceiptUnavailable, clean_image, parse_receipt, recognize

bp = Blueprint('kitchen', __name__)


@bp.record_once
def init(state):
    state.app.extensions['kitchen'] = dict(lock=Lock(), cache=OrderedDict(), counts=Counter(), minute=-1)


@bp.errorhandler(ProviderError)
def provider_error(exc):
    return jsonify(error=str(exc)), exc.status


def limit(service, default):
    """Bound expensive calls both per caller and per server process."""
    state = current_app.extensions['kitchen']
    max_calls = current_app.config.get('KITCHEN_LOOKUP_LIMIT', default)
    minute = int(monotonic() // 60)
    with state['lock']:
        counts = state['counts']
        if state['minute'] != minute:
            counts.clear()
            state['minute'] = minute
        caller = (service, request.remote_addr)
        if counts[service] >= max_calls * 5 or counts[caller] >= max_calls:
            raise ProviderError('Too many requests. Try again in a minute.', 429)
        counts[caller] += 1
        counts[service] += 1


@bp.after_request
def private(response):
    response.headers['Cache-Control'] = 'no-store'
    return response


@bp.post('/receipt')
def receipt():
    if request.content_length and request.content_length > MAX_BYTES + 65536:
        return jsonify(error='Upload a receipt smaller than 8 MB.'), 413
    upload = request.files.get('image')
    if not upload:
        return jsonify(error='Select a receipt photo.'), 400
    limit('receipt', 5)
    try:
        image = clean_image(upload)
    except ValueError as exc:
        return jsonify(error=str(exc)), 400
    try:
        items = parse_receipt(recognize(image))
    except ReceiptUnavailable as exc:
        return jsonify(error=str(exc)), 503
    if not items:
        return jsonify(error='No priced items found. Try an upright, well-lit photo of the item list.'), 422
    return jsonify(items=items)


@bp.post('/recipe')
def recipe():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        return jsonify(error='Enter a recipe name or choose ingredients from your fridge.'), 400
    raw_query = body.get('query')
    query = raw_query.strip() if isinstance(raw_query, str) else None
    has_query = raw_query is not None
    if has_query and not valid_query(query):
        return jsonify(error='Enter a valid recipe name.'), 400
    names = body.get('ingredients')
    if names is None and has_query:
        names = []
    language = body.get('language', 'English')
    if (not isinstance(names, list) or len(names) > 12 or (not has_query and not names)
            or not all(map(valid_query, names))
            or language not in ('English', 'Hindi', 'Kannada', 'Tamil', 'Telugu', 'Malayalam')):
        return jsonify(error='Enter a recipe name or select up to 12 ingredients and a supported language.'), 400
    limit('recipe', 4)
    return jsonify(generate_recipe(current_app.config, names, language, query=query))


def lookup(field, provider, ttl):
    body = request.get_json(silent=True)
    value = body.get(field) if isinstance(body, dict) else None
    if not valid_query(value):
        return jsonify(error=f'Enter a valid {field} name.'), 400
    state = current_app.extensions['kitchen']
    cache = state['cache']
    key = (field, value.strip().casefold())
    with state['lock']:
        if key in cache and cache[key][0] > monotonic():
            return jsonify(cache[key][1])
    limit(field, 15)
    result = provider(current_app.config, value.strip())
    with state['lock']:
        cache[key] = (monotonic() + ttl, result)
        if len(cache) > 256:
            cache.popitem(last=False)
    return jsonify(result)


@bp.post('/nutrition')
def lookup_food():
    return lookup('food', nutrition, 86400)


@bp.post('/weather')
def lookup_weather():
    body = request.get_json(silent=True)
    lat = body.get('lat') if isinstance(body, dict) else None
    lon = body.get('lon') if isinstance(body, dict) else None
    if lat is not None or lon is not None:
        if (type(lat) not in (int, float) or type(lon) not in (int, float)
                or not isfinite(lat) or not isfinite(lon)
                or not -90 <= lat <= 90 or not -180 <= lon <= 180):
            return jsonify(error='Invalid coordinates.'), 400
        # Round to ~110 m for privacy and cache reuse.
        rlat, rlon = round(float(lat), 3), round(float(lon), 3)
        state = current_app.extensions['kitchen']
        cache = state['cache']
        key = ('coords', rlat, rlon)
        with state['lock']:
            if key in cache and cache[key][0] > monotonic():
                return jsonify(cache[key][1])
        limit('weather', 15)
        result = weather(current_app.config, lat=rlat, lon=rlon)
        with state['lock']:
            cache[key] = (monotonic() + 900, result)
            if len(cache) > 256:
                cache.popitem(last=False)
        return jsonify(result)
    return lookup('city', weather, 900)
