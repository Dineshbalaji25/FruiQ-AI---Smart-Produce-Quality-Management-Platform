"""Opt-in delivery for shared kitchens. Run the Flask command every minute."""
import re
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import requests
from flask import current_app
from pywebpush import WebPushException, webpush

from ..database.db import db
from ..database.models import Household, Membership, Reminder


def public_key():
    config = current_app.config
    if config['VAPID_SUBJECT'] and config['VAPID_PRIVATE_KEY']:
        return config['VAPID_PUBLIC_KEY']
    return None


def valid_preference(body):
    zone = body.get('zone')
    if not isinstance(zone, str) or len(zone) > 80:
        return False
    try:
        ZoneInfo(zone)
    except (ZoneInfoNotFoundError, ValueError):
        return False
    if not re.fullmatch(r'(?:[01]\d|2[0-3]):[0-5]\d', str(body.get('time'))):
        return False
    subscription = body.get('subscription')
    if not isinstance(subscription, dict):
        return False
    url, keys = subscription.get('endpoint'), subscription.get('keys')
    # Accept only known push services, never an arbitrary callback URL.
    if not isinstance(url, str) or len(url) > 2048 or not re.fullmatch(
        r'https://(?:fcm\.googleapis\.com/(?:wp|fcm/send)|updates\.push\.services\.mozilla\.com/wpush/v[12]'
        r'|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com/w)/[a-zA-Z0-9_:/=?&.%-]+', url
    ):
        return False
    return (isinstance(keys, dict) and set(keys) == {'auth', 'p256dh'} and
            all(isinstance(keys[k], str) for k in keys) and
            bool(re.fullmatch(r'[A-Za-z0-9_-]{22}={0,2}', keys['auth'])) and
            bool(re.fullmatch(r'[A-Za-z0-9_-]{87}=?', keys['p256dh'])))


class PushSession(requests.Session):
    def post(self, url, **kwargs):
        return super().post(url, allow_redirects=False, **kwargs)


def send_alert(subscription):
    config = current_app.config
    try:
        with PushSession() as session:
            result = webpush(subscription_info=subscription, data='Your shared kitchen has produce to check.',
                             vapid_private_key=config['VAPID_PRIVATE_KEY'],
                             vapid_claims={'sub': config['VAPID_SUBJECT']},
                             requests_session=session, ttl=1800, timeout=8)
            return result.status_code
    except WebPushException as exc:
        return exc.response.status_code if exc.response is not None else 0


def dispatch(now, send=send_alert):
    if not public_key():
        return
    rows = db.session.query(Reminder, Household).join(
        Household, Reminder.household_id == Household.id
    ).join(Membership, (Membership.user_id == Reminder.user_id) &
           (Membership.household_id == Reminder.household_id)).all()
    for preference, house in rows:
        local = now.astimezone(ZoneInfo(preference.zone))
        day = local.date().isoformat()
        if preference.time > local.strftime('%H:%M') or preference.last_sent >= day:
            continue
        if not any(item['checkOn'] and item['checkOn'] <= day for item in house.data['items']):
            continue
        subscription = preference.subscription
        uid = preference.user_id
        # Claim this day atomically before contacting the push service.
        claimed = Reminder.query.filter(Reminder.user_id == uid, Reminder.household_id == house.id,
                                        Reminder.last_sent < day).update({'last_sent': day})
        db.session.commit()
        if not claimed:
            continue
        try:
            status = send(subscription)
        except Exception:
            # Never log the subscription endpoint or the user's keys.
            current_app.logger.warning('Push delivery failed.')
            status = 0
        if status in (404, 410):
            row = db.session.get(Reminder, uid)
            if row and row.subscription == subscription:
                db.session.delete(row)
                db.session.commit()
        elif not 200 <= status < 300:
            Reminder.query.filter_by(user_id=uid, last_sent=day).update({'last_sent': ''})
            db.session.commit()
