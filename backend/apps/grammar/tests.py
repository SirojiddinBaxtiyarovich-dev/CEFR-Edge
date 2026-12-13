"""Grammar Academy: progress persistence, validation, completion rules and the AI tutor endpoint."""
from unittest import mock

from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User
from ai_engine.services import AIServiceError

from .models import GrammarActivity, LessonProgress

BASE = '/api/v1/grammar'
LESSON = 'a1-to-be'


class GrammarProgressTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(username='gina', email='gina@example.com', password='x-Passw0rd!')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def post(self, path, body=None):
        return self.client.post(f'{BASE}/lessons/{path}', body or {}, format='json')

    def test_login_required(self):
        anon = APIClient()
        self.assertEqual(anon.get(f'{BASE}/progress/').status_code, 401)
        self.assertEqual(anon.post(f'{BASE}/lessons/{LESSON}/open/', {}, format='json').status_code, 401)

    def test_empty_progress_has_no_invented_rows(self):
        res = self.client.get(f'{BASE}/progress/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {'passMark': 70, 'lessons': [], 'history': []})

    def test_open_creates_row_once_and_logs_start_once(self):
        self.assertEqual(self.post(f'{LESSON}/open/', {'section': 'rules'}).status_code, 200)
        res = self.post(f'{LESSON}/open/', {'section': 'examples'})
        self.assertEqual(res.json()['lastSection'], 'examples')
        self.assertEqual(res.json()['level'], 'A1')
        self.assertEqual(LessonProgress.objects.count(), 1)
        self.assertEqual(GrammarActivity.objects.filter(kind='started').count(), 1)

    def test_level_comes_from_the_lesson_id(self):
        res = self.post('c2-subjunctive/open/', {'level': 'A1'})
        self.assertEqual(res.json()['level'], 'C2')

    def test_bad_lesson_ids_are_rejected(self):
        for bad in ['x1-foo', 'a1', 'A1-to-be', 'a1-to_be', 'a1--x', 'a1-' + 'x' * 70]:
            self.assertEqual(self.post(f'{bad}/open/').status_code, 404, bad)
        self.assertFalse(LessonProgress.objects.exists())

    def test_invalid_section_is_ignored(self):
        res = self.post(f'{LESSON}/open/', {'section': '<script>'})
        self.assertEqual(res.json()['lastSection'], '')

    def test_practice_counts_and_daily_history(self):
        self.post(f'{LESSON}/practice/', {'correct': True})
        self.post(f'{LESSON}/practice/', {'correct': False})
        res = self.post(f'{LESSON}/practice/', {'correct': True})
        self.assertEqual((res.json()['practiceCorrect'], res.json()['practiceTotal']), (2, 3))
        day = GrammarActivity.objects.get(kind='practice')
        self.assertEqual((day.correct, day.total, day.score), (2, 3, 67))

    def test_practice_requires_boolean(self):
        self.assertEqual(self.post(f'{LESSON}/practice/', {'correct': 'yes'}).status_code, 400)
        self.assertEqual(self.post(f'{LESSON}/practice/', {'correct': 1}).status_code, 400)

    def test_assessment_fail_then_pass_completes_and_keeps_best(self):
        res = self.post(f'{LESSON}/assessment/', {'correct': 5, 'total': 10})
        self.assertEqual(res.json()['score'], 50)
        self.assertFalse(res.json()['passed'])
        self.assertEqual(res.json()['lesson']['status'], 'in_progress')

        res = self.post(f'{LESSON}/assessment/', {'correct': 9, 'total': 10}).json()
        self.assertTrue(res['passed'])
        self.assertTrue(res['newlyCompleted'])
        self.assertEqual(res['lesson']['status'], 'completed')

        # A weaker retake never un-completes the lesson or lowers the best score
        res = self.post(f'{LESSON}/assessment/', {'correct': 3, 'total': 10}).json()
        self.assertFalse(res['newlyCompleted'])
        self.assertEqual(res['lesson']['status'], 'completed')
        self.assertEqual((res['lesson']['bestScore'], res['lesson']['lastScore'], res['lesson']['attempts']), (90, 30, 3))
        self.assertEqual(GrammarActivity.objects.filter(kind='assessment').count(), 3)

    def test_pass_mark_boundary(self):
        self.assertTrue(self.post(f'{LESSON}/assessment/', {'correct': 7, 'total': 10}).json()['passed'])

    def test_assessment_validation(self):
        for body in [{'correct': 11, 'total': 10}, {'correct': -1, 'total': 10}, {'correct': 0, 'total': 0},
                     {'correct': 1, 'total': 51}, {'correct': '5', 'total': 10}, {'correct': True, 'total': 10}, {}]:
            self.assertEqual(self.post(f'{LESSON}/assessment/', body).status_code, 400, body)
        self.assertFalse(GrammarActivity.objects.filter(kind='assessment').exists())

    def test_progress_is_private_per_user(self):
        self.post(f'{LESSON}/assessment/', {'correct': 8, 'total': 8})
        other = User.objects.create_user(username='olim', email='olim@example.com', password='x-Passw0rd!')
        c = APIClient()
        c.force_authenticate(other)
        self.assertEqual(c.get(f'{BASE}/progress/').json()['lessons'], [])
        mine = self.client.get(f'{BASE}/progress/').json()
        self.assertEqual(len(mine['lessons']), 1)
        self.assertEqual([h['kind'] for h in mine['history']], ['assessment', 'started'])


class GrammarTutorTests(TestCase):
    URL = '/api/ai/grammar'

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.lesson = {'title': 'The verb "to be"', 'level': 'A1', 'rules': 'I am, you are, he is'}

    def call(self, body):
        return self.client.post(self.URL, body, format='json')

    @mock.patch('ai_engine.services.generate_text', return_value='  **is** chunki "he" uchinchi shaxs.  ')
    def test_ask_returns_reply_and_uses_lesson_rules(self, gen):
        res = self.call({'mode': 'ask', 'lesson': self.lesson, 'question': 'Why "he is"?', 'level': 'A2'})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json(), {'reply': '**is** chunki "he" uchinchi shaxs.', 'isDemo': False})
        system, prompt = gen.call_args[0]
        self.assertIn('I am, you are, he is', system)
        self.assertIn('CEFR level is A2', system)
        self.assertIn('Why "he is"?', prompt)

    @mock.patch('ai_engine.services.generate_text', return_value='ok')
    def test_signed_in_learner_is_taught_at_profile_level(self, gen):
        user = User.objects.create_user(username='b2', email='b2@example.com', password='x-Passw0rd!', cefr_level='B2')
        self.client.force_authenticate(user)
        self.call({'mode': 'simpler', 'lesson': self.lesson, 'level': 'A1'})
        self.assertIn('CEFR level is B2', gen.call_args[0][0])

    @mock.patch('ai_engine.services.generate_text', return_value='ok')
    def test_why_mode_sends_the_exercise(self, gen):
        ex = {'prompt': 'She ___ a doctor.', 'studentAnswer': 'are', 'correctAnswer': 'is'}
        self.assertEqual(self.call({'mode': 'why', 'lesson': self.lesson, 'exercise': ex}).status_code, 200)
        prompt = gen.call_args[0][1]
        self.assertIn("Learner's answer: are", prompt)
        self.assertIn('Correct answer: is', prompt)
        self.assertNotIn("lesson's own explanation", prompt)

    @mock.patch('ai_engine.services.generate_text', return_value='ok')
    def test_why_mode_passes_the_lessons_own_explanation(self, gen):
        ex = {'prompt': 'She ___ a doctor.', 'studentAnswer': 'are', 'correctAnswer': 'is', 'explanation': 'She bilan is.'}
        self.assertEqual(self.call({'mode': 'why', 'lesson': self.lesson, 'exercise': ex}).status_code, 200)
        self.assertIn("lesson's own explanation of this question (correct; build on it, never contradict it):\nShe bilan is.", gen.call_args[0][1])

    def test_validation(self):
        self.assertEqual(self.call({'mode': 'chat', 'lesson': self.lesson, 'question': 'x'}).status_code, 400)
        self.assertEqual(self.call({'mode': 'ask', 'lesson': {}, 'question': 'x'}).status_code, 400)
        self.assertEqual(self.call({'mode': 'ask', 'lesson': self.lesson, 'question': ' '}).status_code, 400)
        self.assertEqual(self.call({'mode': 'why', 'lesson': self.lesson}).status_code, 400)
        self.assertEqual(self.call({'mode': 'ask', 'lesson': self.lesson, 'question': 'x' * 1001}).status_code, 413)

    @mock.patch('ai_engine.services.generate_text', side_effect=AIServiceError('busy', busy=True))
    def test_ai_failure_is_reported_not_faked(self, _):
        res = self.call({'mode': 'examples', 'lesson': self.lesson})
        self.assertEqual(res.status_code, 503)
        self.assertNotIn('reply', res.json())
