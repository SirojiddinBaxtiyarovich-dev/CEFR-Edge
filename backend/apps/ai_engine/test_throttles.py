"""AI endpoints spend shared Gemini quota, so they must be rate limited."""
from unittest import mock

from django.core.cache import cache
from rest_framework.test import APITestCase

RATES = {
    'auth': '100/min', 'mock_exam': '10/hour',
    'ai_anon': '3/min', 'ai_user': '5/min',
}
FAKE = {
    'reply': 'ok', 'isDemo': False,
    'feedback': {'grammar': 'g', 'vocabulary': 'v', 'fluency': 'f', 'scoreOutOf100': 80},
}
BODY = {'userText': 'I like football.', 'topic': 'Hobby', 'level': 'A2'}


class AIThrottleTests(APITestCase):
    def setUp(self):
        cache.clear()

    def test_anonymous_speaking_is_limited_per_ip(self):
        from rest_framework.throttling import SimpleRateThrottle
        with mock.patch.object(SimpleRateThrottle, 'THROTTLE_RATES', RATES), \
             mock.patch('ai_engine.views.gemini_service.generate_speaking_response', return_value=FAKE):
            codes = [self.client.post('/api/v1/ai/speaking', BODY, format='json').status_code for _ in range(5)]
        self.assertEqual(codes, [200, 200, 200, 429, 429])

    def test_submit_endpoints_are_limited_too(self):
        from rest_framework.throttling import SimpleRateThrottle
        with mock.patch.object(SimpleRateThrottle, 'THROTTLE_RATES', RATES), \
             mock.patch('speaking.views.gemini.generate_speaking_response', return_value=FAKE):
            codes = [self.client.post('/api/v1/speaking/submit/', BODY, format='json').status_code for _ in range(4)]
        self.assertEqual(codes, [200, 200, 200, 429])
