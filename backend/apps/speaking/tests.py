"""Mock exam API tests — Gemini is mocked."""
import json
from unittest import mock

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from ai_engine import services
from .models import MockExam

AI_JSON = json.dumps({
    'band': 6.4,
    'cefrLevel': 'B2',
    'criteria': {
        'fluency': {'band': 6, 'comment': 'Speaks at length.'},
        'lexical': {'band': 6.5, 'comment': 'Good range.'},
        'grammar': {'band': 6, 'comment': 'Some errors.'},
        'pronunciation': {'band': 7, 'comment': 'Clear.'},
    },
    'strengths': ['Good ideas'],
    'improvements': ['Use more linking words'],
    'answers': [{'index': 0, 'comment': 'Nice', 'improved': 'I am from Fergana, a green city.'}],
    'summaryUz': "Yaxshi natija!",
})


def answers(n=2):
    return [{'part': 1, 'question': f'Q{i}?', 'transcript': 'I am from Fergana and I love it', 'durationSec': 20} for i in range(n)]


class MockExamApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()

    def test_questions_have_three_parts(self):
        r = self.client.get('/api/v1/speaking/mock/questions/')
        self.assertEqual(r.status_code, 200)
        parts = r.json()['parts']
        self.assertEqual([p['part'] for p in parts], [1, 2, 3])
        self.assertEqual(len(parts[0]['questions']), 4)
        self.assertIn('cueCard', parts[1])

    @mock.patch.object(services, 'generate_text', return_value=AI_JSON)
    def test_evaluate_anonymous_returns_report_without_saving(self, _):
        r = self.client.post('/api/v1/speaking/mock/evaluate/', {'answers': answers()}, format='json')
        self.assertEqual(r.status_code, 200, r.content)
        body = r.json()
        self.assertEqual(body['band'], 6.5)  # rounded to half band
        self.assertEqual(body['cefrLevel'], 'B2')
        self.assertEqual(len(body['answers']), 2)  # padded to the number of answers
        self.assertEqual(body['summaryUz'], 'Yaxshi natija!')
        self.assertEqual(MockExam.objects.count(), 0)

    @mock.patch.object(services, 'generate_text', return_value=AI_JSON)
    def test_evaluate_logged_in_saves_and_lists_history(self, _):
        user = User.objects.create_user(username='aziza', password='x-very-secret-1')
        self.client.force_authenticate(user)
        r = self.client.post('/api/v1/speaking/mock/evaluate/', {'answers': answers()}, format='json')
        self.assertEqual(r.status_code, 200)
        exam = MockExam.objects.get()
        self.assertEqual((float(exam.band), exam.cefr_level, exam.word_count), (6.5, 'B2', 16))
        h = self.client.get('/api/v1/speaking/mock/history/').json()
        self.assertEqual(h[0]['band'], 6.5)

    def test_rejects_bad_input(self):
        for body in [{}, {'answers': []}, {'answers': [{'part': 5, 'question': 'x', 'transcript': 'y'}]},
                     {'answers': answers(13)}, {'answers': [{'part': 1, 'question': 'Q', 'transcript': '   '}]}]:
            r = self.client.post('/api/v1/speaking/mock/evaluate/', body, format='json')
            self.assertEqual(r.status_code, 400, body)

    @mock.patch.object(services, 'generate_text', side_effect=services.AIServiceError('limit', busy=True, quota=True))
    def test_quota_error_maps_to_503(self, _):
        r = self.client.post('/api/v1/speaking/mock/evaluate/', {'answers': answers()}, format='json')
        self.assertEqual(r.status_code, 503)
        self.assertIn('limit', r.json()['error'])

    @mock.patch.object(services, 'generate_text', return_value=AI_JSON)
    def test_throttled_after_ten_per_hour(self, _):
        codes = [self.client.post('/api/v1/speaking/mock/evaluate/', {'answers': answers(1)}, format='json').status_code
                 for _ in range(11)]
        self.assertEqual(codes[:10], [200] * 10)
        self.assertEqual(codes[10], 429)
