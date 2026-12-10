"""Key rotation tests — Gemini is mocked, no network calls."""
from types import SimpleNamespace
from unittest import mock

from django.test import TestCase, override_settings
from google.genai import errors as genai_errors

from . import services
from .models import AISettings, GeminiAPIKey


def api_error(code, status, message='error'):
    return genai_errors.APIError(code, {'error': {'code': code, 'status': status, 'message': message}})


def ok(text='hello', tokens=120):
    return SimpleNamespace(text=text, usage_metadata=SimpleNamespace(total_token_count=tokens))


class FakeClients:
    """Maps api_key -> list of results/exceptions returned in order."""

    def __init__(self, script):
        self.script = script
        self.calls = []

    def __call__(self, api_key):
        def generate_content(model, contents, config):
            self.calls.append((api_key, model))
            step = self.script[api_key].pop(0) if self.script[api_key] else ok()
            if isinstance(step, Exception):
                raise step
            return step
        return SimpleNamespace(models=SimpleNamespace(generate_content=generate_content))


@override_settings(GEMINI_API_KEY='', GEMINI_MODEL='primary-model')
@mock.patch.object(services, 'FALLBACK_MODEL', 'fallback-model')
@mock.patch.object(services.time, 'sleep', lambda s: None)
class KeyRotationTests(TestCase):
    def setUp(self):
        services._env_key_blocked_until = None
        AISettings.load()
        self.k1 = GeminiAPIKey.objects.create(name='Asosiy', api_key='KEY1-aaaaaaaaaaaaaaaaaaaa', priority=1)
        self.k2 = GeminiAPIKey.objects.create(name='Zaxira', api_key='KEY2-bbbbbbbbbbbbbbbbbbbb', priority=2)

    def run_with(self, script):
        fake = FakeClients(script)
        with mock.patch.object(services, '_get_client', fake):
            return services.generate_text('sys', 'user'), fake

    def test_uses_first_key_and_records_tokens(self):
        text, fake = self.run_with({self.k1.api_key: [ok(tokens=250)], self.k2.api_key: []})
        self.assertEqual(text, 'hello')
        self.assertEqual(fake.calls, [(self.k1.api_key, 'primary-model')])
        self.k1.refresh_from_db()
        self.assertEqual((self.k1.tokens_used_today(), self.k1.requests_used_today()), (250, 1))

    def test_quota_on_all_models_switches_to_next_key(self):
        quota = api_error(429, 'RESOURCE_EXHAUSTED', 'Quota exceeded: GenerateRequestsPerDay')
        text, fake = self.run_with({self.k1.api_key: [quota, quota], self.k2.api_key: [ok()]})
        self.assertEqual(text, 'hello')
        self.k1.refresh_from_db()
        self.assertEqual(self.k1.status, GeminiAPIKey.Status.EXHAUSTED)
        self.assertIsNotNone(self.k1.blocked_until)
        self.assertEqual(fake.calls[-1][0], self.k2.api_key)
        # Next request goes straight to key 2
        _, fake = self.run_with({self.k1.api_key: [], self.k2.api_key: [ok()]})
        self.assertEqual({c[0] for c in fake.calls}, {self.k2.api_key})

    def test_quota_on_primary_only_uses_fallback_model_same_key(self):
        quota = api_error(429, 'RESOURCE_EXHAUSTED')
        text, fake = self.run_with({self.k1.api_key: [quota, ok()], self.k2.api_key: []})
        self.assertEqual(fake.calls, [(self.k1.api_key, 'primary-model'), (self.k1.api_key, 'fallback-model')])
        self.k1.refresh_from_db()
        self.assertEqual(self.k1.status, GeminiAPIKey.Status.ACTIVE)

    def test_invalid_key_is_marked_and_skipped(self):
        bad = api_error(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key. API_KEY_INVALID')
        text, _ = self.run_with({self.k1.api_key: [bad], self.k2.api_key: [ok()]})
        self.assertEqual(text, 'hello')
        self.k1.refresh_from_db()
        self.assertEqual(self.k1.status, GeminiAPIKey.Status.INVALID)

    def test_all_keys_exhausted_raises_quota_error(self):
        quota = api_error(429, 'RESOURCE_EXHAUSTED', 'PerDay')
        with self.assertRaises(services.AIServiceError) as ctx:
            self.run_with({self.k1.api_key: [quota, quota], self.k2.api_key: [quota, quota]})
        self.assertTrue(ctx.exception.quota)
        # Admin presses "Qayta faollashtirish" -> works again without restart
        self.k2.refresh_from_db()
        self.k2.reactivate()
        text, _ = self.run_with({self.k1.api_key: [], self.k2.api_key: [ok()]})
        self.assertEqual(text, 'hello')

    def test_daily_token_limit_skips_key(self):
        self.k1.daily_token_limit = 100
        self.k1.save()
        self.run_with({self.k1.api_key: [ok(tokens=150)], self.k2.api_key: []})
        _, fake = self.run_with({self.k1.api_key: [], self.k2.api_key: [ok()]})
        self.assertEqual({c[0] for c in fake.calls}, {self.k2.api_key})
        # Raising the limit in the admin makes it usable again
        self.k1.refresh_from_db()
        self.k1.daily_token_limit = 10_000
        self.k1.save()
        _, fake = self.run_with({self.k1.api_key: [ok()], self.k2.api_key: []})
        self.assertEqual(fake.calls[0][0], self.k1.api_key)

    def test_disabled_key_never_used(self):
        self.k1.is_enabled = False
        self.k1.save()
        _, fake = self.run_with({self.k1.api_key: [ok()], self.k2.api_key: [ok()]})
        self.assertEqual({c[0] for c in fake.calls}, {self.k2.api_key})

    @override_settings(GEMINI_API_KEY='ENV-KEY-cccccccccccccccccc')
    def test_env_key_is_last_fallback(self):
        quota = api_error(429, 'RESOURCE_EXHAUSTED')
        text, fake = self.run_with({
            self.k1.api_key: [quota, quota], self.k2.api_key: [quota, quota], 'ENV-KEY-cccccccccccccccccc': [ok()],
        })
        self.assertEqual(fake.calls[-1][0], 'ENV-KEY-cccccccccccccccccc')

    def test_overload_still_retries(self):
        busy = api_error(503, 'UNAVAILABLE')
        text, fake = self.run_with({self.k1.api_key: [busy, ok()], self.k2.api_key: []})
        self.assertEqual(text, 'hello')
        self.assertEqual(len(fake.calls), 2)


class MockExamGradingTests(TestCase):
    """Writing/Speaking rubric grading used by the level mock exam. Gemini is mocked."""

    CRITERIA = {'task': {'score': 70, 'comment': 'a'}, 'fluency': {'score': 60, 'comment': 'b'},
                'lexical': {'score': 50, 'comment': 'c'}, 'grammar': {'score': 40, 'comment': 'd'}}

    def test_speaking_is_graded_from_a_transcript_and_empty_speech_scores_zero(self):
        import json
        transcription = json.dumps({'recordings': [
            {'id': 'recording A', 'transcript': 'I go to the market every weekend', 'delivery': 'steady'},
            {'id': 'B', 'transcript': '  ', 'delivery': ''},
        ]})
        grading = json.dumps({'criteria': self.CRITERIA, 'cefrLevel': 'B1', 'tasks': [
            {'id': 'task A', 'score': 65, 'comment': 'good', 'errors': [{'quote': 'I go', 'fix': 'I usually go', 'note': 'x'}]},
            {'id': 'B', 'score': 80, 'comment': 'invented praise', 'errors': []},
            {'id': 'C', 'score': 90, 'comment': 'no recording', 'errors': []},
        ]})
        items = [{'id': i, 'prompt': 'q', 'modelAnswer': 'm', 'audio': b'x' * 300 if i != 'C' else None, 'mime': 'audio/webm'} for i in 'ABC']
        with mock.patch.object(services, 'generate_text', side_effect=[transcription, grading]) as gen:
            result = services.GeminiService().grade_mock_speaking(items)
        self.assertEqual(gen.call_count, 2)  # one transcription call, one grading call
        by_id = {t['id']: t for t in result['tasks']}
        self.assertEqual((by_id['A']['score'], by_id['A']['transcript']), (65, 'I go to the market every weekend'))
        self.assertEqual(by_id['A']['errors'][0]['fix'], 'I usually go')
        self.assertEqual(by_id['B']['score'], 0)  # no speech was heard, whatever the grader said
        self.assertEqual(by_id['C']['score'], 0)  # nothing recorded
        self.assertEqual(set(result['criteria']), {'task', 'fluency', 'lexical', 'grammar'})
        self.assertEqual(result['cefrLevel'], 'B1')

    def test_unparseable_ai_output_raises_and_scores_are_clamped(self):
        import json
        with mock.patch.object(services, 'generate_text', return_value='not json at all'):
            with self.assertRaises(services.AIServiceError):
                services.GeminiService().grade_mock_writing([{'id': 'W', 'prompt': 'p', 'text': 'hello there', 'modelAnswer': 'm', 'targetWords': '50'}])
        wild = json.dumps({'criteria': {k: {'score': 250, 'comment': ''} for k in ('task', 'coherence', 'lexical', 'grammar')},
                           'cefrLevel': 'Z9', 'tasks': [{'id': 'W', 'score': -5}]})
        with mock.patch.object(services, 'generate_text', return_value=wild):
            result = services.GeminiService().grade_mock_writing([{'id': 'W', 'prompt': 'p', 'text': 'hello there', 'modelAnswer': 'm', 'targetWords': '50'}])
        self.assertEqual({c['score'] for c in result['criteria'].values()}, {100})
        self.assertEqual(result['tasks'][0]['score'], 0)
        self.assertIsNone(result['cefrLevel'])
