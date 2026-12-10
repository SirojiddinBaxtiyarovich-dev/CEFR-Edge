"""Level progression through the four-skill mock exam: per-skill thresholds, one-way unlocking and tamper resistance."""
import json
import shutil
import tempfile
from datetime import timedelta
from pathlib import Path
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase as DjangoTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from ai_engine.services import AIServiceError, GeminiService
from speaking.models import MockExam, SpeakingSession

from . import mock_exam
from .config import get_config
from .models import LevelProgress, MockAttempt, SkillResult

REAL_CONTENT = Path(__file__).resolve().parent / 'mock_content'
BASE = '/api/v1/levels'


def fake_report(skill, score):
    names = GeminiService.MOCK_RUBRIC[skill]
    tasks = [t['id'] for t in mock_exam.exam()[skill]['tasks']]
    return {
        'criteria': {n: {'score': score, 'comment': 'ok'} for n in names},
        'cefrLevel': 'B2',
        'tasks': [{'id': t, 'score': score, 'comment': 'fine', 'errors': [{'quote': 'he go', 'fix': 'he goes', 'note': 'agreement'}],
                   **({'transcript': 'hello'} if skill == 'speaking' else {})} for t in tasks],
        'strengths': ['clear'], 'recommendations': ['practise'], 'summaryUz': 'yaxshi',
    }


class TestCase(DjangoTestCase):
    """Runs against a copy of the real mock whose Listening audio is a placeholder file."""

    with_audio = True

    def setUp(self):
        cache.clear()  # throttle counters live in the cache; keep tests independent
        self.tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.tmp, True)
        src = REAL_CONTENT / 'successors-mock-8'
        dst = Path(self.tmp) / 'successors-mock-8'
        (dst / 'audio').mkdir(parents=True)
        shutil.copytree(src / 'images', dst / 'images')
        for name in ('exam.json', 'answer_key.json', 'model_answers.json'):
            shutil.copy(src / name, dst / name)
        if self.with_audio:
            for i in range(1, 7):
                (dst / 'audio' / f'part{i}.mp3').write_bytes(b'ID3-test-audio-' + bytes([i]) * 64)
        patcher = override_settings(LEVEL_MOCK_CONTENT_DIR=self.tmp, MEDIA_ROOT=Path(self.tmp) / 'media')
        patcher.enable()
        self.addCleanup(patcher.disable)
        self.key = json.loads((src / 'answer_key.json').read_text())


def make_user(name='learner'):
    user = User.objects.create_user(name, f'{name}@example.com', 'Passw0rd!123')
    client = APIClient()
    client.force_authenticate(user)
    return user, client


def level_of(client):
    return client.get(f'{BASE}/me/').json()['currentLevel']


def state(client, skill):
    return client.get(f'{BASE}/me/').json()['attempt']['skills'][skill]


class Exam:
    """Drives the API like the front end does."""

    def __init__(self, test, client):
        self.t, self.c = test, client

    def start(self, skill):
        return self.c.post(f'{BASE}/mock/skills/{skill}/start/', {}, format='json')

    def auto(self, skill, correct):
        """Take Listening/Reading answering exactly `correct` questions correctly."""
        res = self.start(skill)
        assert res.status_code in (200, 201), res.content
        answers = {}
        for i, (n, accepted) in enumerate(self.t.key[skill].items()):
            answers[n] = accepted[0] if i < correct else 'zzz-wrong'
        return self.c.post(f'{BASE}/mock/skills/{skill}/submit/', {'answers': answers}, format='json')

    def writing(self, score, text='I would like to join the workshop because it helps teamwork and communication at work. ' * 3):
        res = self.start('writing')
        assert res.status_code in (200, 201), res.content
        answers = {t['id']: text for t in mock_exam.exam()['writing']['tasks']}
        with mock.patch('levels.services.gemini.grade_mock_writing', return_value=fake_report('writing', score)):
            return self.c.post(f'{BASE}/mock/skills/writing/submit/', {'answers': answers}, format='json')

    def speaking(self, score, record=True):
        res = self.start('speaking')
        assert res.status_code in (200, 201), res.content
        files = {}
        if record:
            files = {f"audio_{t['id']}": SimpleUploadedFile(f"{t['id']}.webm", b'webm' * 100, content_type='audio/webm;codecs=opus')
                     for t in mock_exam.exam()['speaking']['tasks']}
        with mock.patch('levels.services.gemini.grade_mock_speaking', return_value=fake_report('speaking', score)):
            return self.c.post(f'{BASE}/mock/skills/speaking/submit/', files, format='multipart')

    def pass_all(self, L=35, R=35, W=100, S=100):
        return [self.auto('listening', L), self.auto('reading', R), self.writing(W), self.speaking(S)]


class StartingStateTests(TestCase):
    def test_every_new_user_starts_at_level_1_with_per_skill_thresholds(self):
        _, client = make_user()
        me = client.get(f'{BASE}/me/').json()
        self.assertEqual(me['currentLevel'], 1)
        self.assertEqual(me['cefr'], 'A1')
        self.assertEqual(me['maxLevel'], 6)
        self.assertEqual([l['cefr'] for l in me['levels']], ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])
        self.assertEqual(me['thresholds']['listening'], {'passMark': 15, 'max': 35})
        self.assertEqual(me['thresholds']['writing'], {'passMark': 40, 'max': 100})
        self.assertIsNone(me['attempt'])

    def test_anonymous_users_are_rejected(self):
        client = APIClient()
        self.assertEqual(client.get(f'{BASE}/me/').status_code, 401)
        self.assertEqual(client.post(f'{BASE}/mock/skills/reading/start/', {}, format='json').status_code, 401)

    def test_the_old_multiple_choice_quiz_endpoints_are_gone(self):
        _, client = make_user()
        self.assertEqual(client.post(f'{BASE}/exam/start/', {}, format='json').status_code, 404)

    def test_exam_content_is_the_real_mock_and_never_leaks_answers(self):
        _, client = make_user()
        body = client.post(f'{BASE}/mock/skills/reading/start/', {}, format='json').json()
        questions = [q for p in body['content']['parts'] for q in p['questions']]
        self.assertEqual([q['n'] for q in questions], list(range(1, 36)))
        raw = json.dumps(body)
        for forbidden in ('answer_key', 'correctAnswer', '"correct"', 'modelAnswer'):
            self.assertNotIn(forbidden, raw)
        # The first gap-fill answer of the key must not be sent anywhere in a question object
        self.assertTrue(all('answer' not in q for q in questions))

    def test_all_four_skills_have_content_and_a_complete_key(self):
        exam = mock_exam.exam()
        self.assertEqual(len(mock_exam.question_numbers('listening')), 35)
        self.assertEqual(len(mock_exam.question_numbers('reading')), 35)
        key = self.key
        for skill in ('listening', 'reading'):
            self.assertEqual(sorted(map(int, key[skill])), list(range(1, 36)))
        model = mock_exam.model_answers()
        self.assertEqual({t['id'] for t in exam['writing']['tasks']}, set(model['writing']))
        self.assertEqual({t['id'] for t in exam['speaking']['tasks']}, set(model['speaking']))


class MissingAudioTests(TestCase):
    with_audio = False

    def test_listening_cannot_be_taken_until_the_recordings_exist(self):
        _, client = make_user()
        me = client.get(f'{BASE}/me/').json()
        self.assertFalse(me['mock']['listeningAvailable'])
        self.assertIn('recordings', me['unavailable']['listening'])
        self.assertIsNone(me['unavailable']['reading'])
        res = client.post(f'{BASE}/mock/skills/listening/start/', {}, format='json')
        self.assertEqual(res.status_code, 503)
        self.assertIn('recordings', res.json()['error'])
        # the other three skills are not blocked
        self.assertEqual(client.post(f'{BASE}/mock/skills/reading/start/', {}, format='json').status_code, 201)


class AutoMarkedSkillTests(TestCase):
    def test_exact_thresholds_for_listening_and_reading(self):
        for skill in ('listening', 'reading'):
            _, client = make_user(f'u_{skill}')
            ex = Exam(self, client)
            low = ex.auto(skill, 14).json()
            self.assertEqual((low['score'], low['passed']), (14, False), skill)
            self.assertEqual(low['passMark'], 15)
            ok = ex.auto(skill, 15).json()  # retake
            self.assertEqual((ok['score'], ok['passed'], ok['number']), (15, True, 2), skill)

    def test_unanswered_and_wrong_answers_count_as_wrong_and_gaps_ignore_case_and_hyphens(self):
        _, client = make_user()
        ex = Exam(self, client)
        ex.start('reading')
        answers = {'1': 'SCHOOL', '2': ' different ', '3': 'wrong'}
        res = client.post(f'{BASE}/mock/skills/reading/submit/', {'answers': answers}, format='json').json()
        self.assertEqual(res['score'], 2)
        ex.start('listening')
        res = client.post(f'{BASE}/mock/skills/listening/submit/', {'answers': {'14': 'T shirts', '10': 'thirty', '9': 'Bed'}}, format='json').json()
        self.assertEqual(res['score'], 3)

    def test_failed_result_shows_mistakes_but_hides_correct_answers_until_passed(self):
        _, client = make_user()
        ex = Exam(self, client)
        failed = ex.auto('reading', 10).json()
        self.assertFalse(failed['passed'])
        self.assertEqual(len(failed['detail']['mistakes']), 25)
        self.assertNotIn('correctAnswer', json.dumps(failed['detail']))
        self.assertTrue(failed['detail']['recommendations'])
        passed = ex.auto('reading', 30).json()
        self.assertIn('correctAnswer', json.dumps(passed['detail']))

    def test_per_part_breakdown_is_returned(self):
        _, client = make_user()
        res = Exam(self, client).auto('listening', 8).json()
        self.assertEqual([p['correct'] for p in res['detail']['parts']], [8, 0, 0, 0, 0, 0])

    def test_invalid_answers_are_rejected_and_do_not_close_the_skill(self):
        _, client = make_user()
        Exam(self, client).start('reading')
        url = f'{BASE}/mock/skills/reading/submit/'
        for bad in ({'answers': 'x'}, {'answers': {'99': 'a'}}, {'answers': {'1': 5}}, {'answers': {'1': 'x' * 200}}, {}):
            self.assertEqual(client.post(url, bad, format='json').status_code, 400, bad)
        self.assertEqual(state(client, 'reading')['state'], 'in_progress')


class AiGradedSkillTests(TestCase):
    def test_writing_score_is_the_mean_of_the_cefr_criteria_and_is_saved_with_feedback(self):
        _, client = make_user()
        res = Exam(self, client).writing(55).json()
        self.assertEqual((res['score'], res['passed'], res['cefr']), (55, True, 'B2'))
        d = res['detail']
        self.assertEqual(set(d['criteria']), {'task', 'coherence', 'lexical', 'grammar'})
        self.assertEqual(len(d['tasks']), 3)
        self.assertEqual(d['tasks'][0]['errors'][0]['fix'], 'he goes')
        self.assertTrue(d['recommendations'] and d['summaryUz'])
        self.assertIn('modelAnswers', d)  # model answers are revealed once passed

    def test_writing_below_threshold_fails_and_keeps_model_answers_hidden(self):
        _, client = make_user()
        res = Exam(self, client).writing(39).json()
        self.assertFalse(res['passed'])
        self.assertNotIn('modelAnswers', res['detail'])

    def test_speaking_is_graded_from_the_recordings_and_stores_them_privately(self):
        user, client = make_user()
        res = Exam(self, client).speaking(60).json()
        self.assertEqual((res['score'], res['passed']), (60, True))
        self.assertEqual(set(res['detail']['criteria']), {'task', 'fluency', 'lexical', 'grammar'})
        self.assertTrue(all(t['recorded'] for t in res['detail']['tasks']))
        stored = SkillResult.objects.get(pk=res['id']).answers
        self.assertEqual(len(stored), 8)
        self.assertTrue(all(Path(v['path']).is_file() for v in stored.values()))
        self.assertNotIn('path', json.dumps(res))

    def test_empty_submissions_score_zero_without_calling_the_ai(self):
        _, client = make_user()
        ex = Exam(self, client)
        with mock.patch('levels.services.gemini.grade_mock_writing', side_effect=AssertionError('AI must not be called')):
            ex.start('writing')
            res = client.post(f'{BASE}/mock/skills/writing/submit/', {'answers': {}}, format='json').json()
        self.assertEqual((res['score'], res['passed']), (0, False))
        res = ex.speaking(90, record=False).json()  # fake AI would say 90, but nothing was recorded
        self.assertEqual((res['score'], res['passed']), (0, False))

    def test_a_task_without_recording_scores_zero_even_if_the_ai_is_generous(self):
        _, client = make_user()
        ex = Exam(self, client)
        ex.start('speaking')
        file = SimpleUploadedFile('a.webm', b'webm' * 100, content_type='audio/webm')
        with mock.patch('levels.services.gemini.grade_mock_speaking', return_value=fake_report('speaking', 80)):
            res = client.post(f'{BASE}/mock/skills/speaking/submit/', {'audio_S1.1-1': file}, format='multipart').json()
        by_id = {t['id']: t for t in res['detail']['tasks']}
        self.assertEqual(by_id['S1.1-1']['score'], 80)
        self.assertEqual(by_id['S2']['score'], 0)

    def test_unsupported_or_oversized_recordings_are_rejected(self):
        _, client = make_user()
        Exam(self, client).start('speaking')
        bad = SimpleUploadedFile('a.exe', b'MZ' * 200, content_type='application/octet-stream')
        res = client.post(f'{BASE}/mock/skills/speaking/submit/', {'audio_S2': bad}, format='multipart')
        self.assertEqual(res.status_code, 415)
        self.assertEqual(state(client, 'speaking')['state'], 'in_progress')

    def test_when_the_ai_is_down_the_answer_is_kept_and_can_be_graded_later(self):
        _, client = make_user()
        ex = Exam(self, client)
        ex.start('writing')
        answers = {t['id']: 'I like it. ' * 20 for t in mock_exam.exam()['writing']['tasks']}
        with mock.patch('levels.services.gemini.grade_mock_writing', side_effect=AIServiceError('busy', busy=True)):
            res = client.post(f'{BASE}/mock/skills/writing/submit/', {'answers': answers}, format='json')
        self.assertEqual(res.status_code, 202)
        self.assertEqual(state(client, 'writing')['state'], 'grading')
        self.assertEqual(client.post(f'{BASE}/mock/skills/writing/start/', {}, format='json').status_code, 409)
        with mock.patch('levels.services.gemini.grade_mock_writing', return_value=fake_report('writing', 70)):
            res = client.post(f'{BASE}/mock/skills/writing/regrade/', {}, format='json')
        self.assertEqual((res.status_code, res.json()['score'], res.json()['passed']), (200, 70, True))
        self.assertEqual(SkillResult.objects.filter(skill='writing').count(), 1)  # same submission, no resubmit needed

    def test_regrade_does_nothing_for_an_already_graded_skill(self):
        _, client = make_user()
        Exam(self, client).writing(70)
        with mock.patch('levels.services.gemini.grade_mock_writing', side_effect=AssertionError('no second grading')):
            res = client.post(f'{BASE}/mock/skills/writing/regrade/', {}, format='json')
        self.assertEqual(res.status_code, 200)


class FourSkillRuleTests(TestCase):
    """The core rule: ALL four skills must pass. A high total never compensates for a weak skill."""

    def test_passing_all_four_skills_unlocks_the_next_level(self):
        _, client = make_user()
        results = Exam(self, client).pass_all(L=15, R=15, W=40, S=40)  # exactly the thresholds
        self.assertTrue(all(r.json()['passed'] for r in results))
        me = client.get(f'{BASE}/me/').json()
        self.assertEqual(me['currentLevel'], 2)
        self.assertEqual(me['cefr'], 'A2')
        self.assertEqual(me['thresholds']['reading'], {'passMark': 17, 'max': 35})
        self.assertIsNone(me['attempt'])
        last = me['history'][0]
        self.assertEqual((last['status'], last['advanced'], last['levelBefore'], last['levelAfter']), ('passed', True, 1, 2))
        self.assertEqual(last['passedCount'], 4)

    def test_perfect_listening_and_reading_cannot_make_up_for_failed_speaking(self):
        _, client = make_user()
        ex = Exam(self, client)
        ex.auto('listening', 35), ex.auto('reading', 35), ex.writing(100)
        res = ex.speaking(39).json()
        self.assertFalse(res['passed'])
        self.assertEqual(level_of(client), 1)
        me = client.get(f'{BASE}/me/').json()
        self.assertEqual(me['attempt']['status'], 'open')
        self.assertEqual({s: v['state'] for s, v in me['attempt']['skills'].items()},
                         {'listening': 'passed', 'reading': 'passed', 'writing': 'passed', 'speaking': 'failed'})

    def test_each_skill_alone_can_block_progression(self):
        for weak in ('listening', 'reading', 'writing', 'speaking'):
            _, client = make_user(f'weak_{weak}')
            marks = {'L': 35, 'R': 35, 'W': 100, 'S': 100}
            marks[weak[0].upper()] = 1
            Exam(self, client).pass_all(**marks)
            self.assertEqual(level_of(client), 1, weak)

    def test_only_failed_skills_are_retaken_and_passing_them_then_unlocks_the_level(self):
        _, client = make_user()
        ex = Exam(self, client)
        ex.pass_all(L=35, R=10, W=20, S=100)
        self.assertEqual(level_of(client), 1)
        states = {s: v['state'] for s, v in client.get(f'{BASE}/me/').json()['attempt']['skills'].items()}
        self.assertEqual(states, {'listening': 'passed', 'reading': 'failed', 'writing': 'failed', 'speaking': 'passed'})
        # a passed skill cannot be redone
        self.assertEqual(ex.start('listening').status_code, 409)
        ex.auto('reading', 30)
        self.assertEqual(level_of(client), 1)  # writing still failed
        res = ex.writing(75).json()
        self.assertEqual(res['number'], 2)
        self.assertEqual(level_of(client), 2)

    def test_every_submission_is_kept_as_history_and_the_latest_one_counts(self):
        _, client = make_user()
        ex = Exam(self, client)
        ex.auto('reading', 5)
        ex.auto('reading', 20)
        rows = list(SkillResult.objects.filter(skill='reading').order_by('number').values_list('number', 'score', 'passed'))
        self.assertEqual(rows, [(1, 5, False), (2, 20, True)])

    def test_next_level_uses_its_own_higher_thresholds(self):
        user, client = make_user()
        Exam(self, client).pass_all()
        self.assertEqual(level_of(client), 2)
        ex = Exam(self, client)
        self.assertFalse(ex.auto('listening', 16).json()['passed'])  # 15 was enough on level 1, 17 is needed now
        self.assertTrue(ex.auto('listening', 17).json()['passed'])
        self.assertFalse(ex.writing(44).json()['passed'])
        self.assertTrue(ex.writing(45).json()['passed'])

    def test_whole_ladder_to_the_top_and_no_exam_after_it(self):
        _, client = make_user()
        for expected in range(2, 7):
            Exam(self, client).pass_all()
            self.assertEqual(level_of(client), expected)
        me = client.get(f'{BASE}/me/').json()
        self.assertTrue(me['atTopLevel'])
        self.assertEqual(me['cefr'], 'C2')
        self.assertEqual(client.post(f'{BASE}/mock/start/', {}, format='json').status_code, 409)
        self.assertEqual(client.post(f'{BASE}/mock/skills/reading/start/', {}, format='json').status_code, 409)

    def test_xp_and_practice_never_affect_the_level(self):
        """Preparation points (XP) and the speaking-practice mock are not level-exam scores."""
        user, client = make_user()
        for i in range(60):
            SpeakingSession.objects.create(user=user, topic=f't{i}', level='A1', score=100, word_count=50)
        MockExam.objects.create(user=user, band=9, cefr_level='C2', fluency=9, lexical=9, grammar=9, pronunciation=9)
        self.assertGreater(client.get(f'{BASE.replace("levels", "community")}/progress/').json()['xp'], 100)
        self.assertEqual(level_of(client), 1)
        self.assertNotIn('"xp"', client.get(f'{BASE}/me/').content.decode())


class TamperingTests(TestCase):
    def test_no_way_to_choose_or_change_the_level_from_the_client(self):
        user, client = make_user()
        res = client.post(f'{BASE}/mock/start/', {'level': 5}, format='json')
        self.assertEqual(res.json()['level'], 1)
        for path in ('me/', 'mock/start/'):
            for payload in ({'currentLevel': 5}, {'level': 5}):
                client.post(f'{BASE}/{path}', payload, format='json')
                client.patch(f'{BASE}/{path}', payload, format='json')
        self.assertEqual(level_of(client), 1)
        self.assertEqual(LevelProgress.objects.get(user=user).current_level, 1)

    def test_submit_ignores_client_supplied_scores(self):
        _, client = make_user()
        Exam(self, client).start('reading')
        res = client.post(f'{BASE}/mock/skills/reading/submit/', {'answers': {}, 'score': 35, 'passed': True, 'level': 6}, format='json').json()
        self.assertEqual((res['score'], res['passed']), (0, False))

    def test_cannot_submit_a_skill_that_was_not_started_or_twice(self):
        _, client = make_user()
        url = f'{BASE}/mock/skills/reading/submit/'
        self.assertEqual(client.post(url, {'answers': {}}, format='json').status_code, 404)
        Exam(self, client).start('reading')
        self.assertEqual(client.post(url, {'answers': {}}, format='json').status_code, 200)
        self.assertEqual(client.post(url, {'answers': {}}, format='json').status_code, 409)

    def test_unknown_skill_is_rejected(self):
        _, client = make_user()
        self.assertEqual(client.post(f'{BASE}/mock/skills/grammar/start/', {}, format='json').status_code, 404)
        self.assertEqual(client.post(f'{BASE}/mock/skills/grammar/submit/', {}, format='json').status_code, 404)

    def test_users_only_see_their_own_results(self):
        _, a = make_user('a')
        _, b = make_user('b')
        rid = Exam(self, a).auto('reading', 20).json()['id']
        self.assertEqual(a.get(f'{BASE}/mock/results/{rid}/').status_code, 200)
        self.assertEqual(b.get(f'{BASE}/mock/results/{rid}/').status_code, 404)
        self.assertEqual(b.get(f'{BASE}/me/').json()['attempt'], None)

    def test_a_late_submission_expires_and_does_not_pass(self):
        _, client = make_user()
        Exam(self, client).start('reading')
        SkillResult.objects.update(expires_at=timezone.now() - timedelta(hours=1))
        res = client.post(f'{BASE}/mock/skills/reading/submit/', {'answers': {'1': 'school'}}, format='json')
        self.assertEqual(res.status_code, 410)
        row = SkillResult.objects.get()
        self.assertEqual((row.status, row.passed, row.score), ('expired', False, 0))
        # it can simply be retaken
        self.assertEqual(Exam(self, client).start('reading').status_code, 201)

    def test_an_unfinished_skill_is_resumed_with_the_same_deadline(self):
        _, client = make_user()
        ex = Exam(self, client)
        first = ex.start('reading').json()
        again = ex.start('reading')
        self.assertEqual(again.status_code, 200)
        self.assertTrue(again.json()['resumed'])
        self.assertEqual(first['result']['expiresAt'], again.json()['result']['expiresAt'])

    def test_a_stale_attempt_cannot_advance_a_learner_who_already_moved_on(self):
        user, client = make_user()
        ex = Exam(self, client)
        ex.pass_all(L=35, R=35, W=100, S=0)  # speaking failed: attempt still open at level 1
        LevelProgress.objects.filter(user=user).update(current_level=3)
        ex.speaking(100)  # opens a fresh mock for level 3; the old level-1 mock is void
        self.assertEqual(level_of(client), 3)  # not 2, not 4
        old = MockAttempt.objects.get(user=user, level=1)
        self.assertEqual((old.status, old.advanced), ('void', False))


class AudioAccessTests(TestCase):
    def test_recordings_are_served_only_while_sitting_listening_and_without_path_tricks(self):
        _, client = make_user()
        self.assertEqual(client.get(f'{BASE}/mock/audio/part1/').status_code, 403)
        Exam(self, client).start('listening')
        res = client.get(f'{BASE}/mock/audio/part1/')
        self.assertEqual((res.status_code, res['Content-Type']), (200, 'audio/mpeg'))
        self.assertEqual(client.get(f'{BASE}/mock/audio/part9/').status_code, 404)
        self.assertEqual(client.get(f'{BASE}/mock/audio/..%2Fexam/').status_code, 404)

    def test_only_exam_images_are_served(self):
        _, client = make_user()
        self.assertEqual(client.get(f'{BASE}/mock/image/listening-part4-map.jpg/').status_code, 200)
        self.assertEqual(client.get(f'{BASE}/mock/image/exam.json/').status_code, 404)
        self.assertEqual(APIClient().get(f'{BASE}/mock/image/listening-part4-map.jpg/').status_code, 200)


class ConfigurableThresholdTests(TestCase):
    def _cfg(self, **kw):
        base = {'pass_marks': [10, 12], 'writing_marks': [30, 40], 'speaking_marks': [30, 40], 'labels': list('ABC'), 'questions_per_exam': 35}
        base.update(kw)
        return override_settings(LEVEL_PROGRESSION=base)

    def test_thresholds_of_every_skill_come_from_settings(self):
        with self._cfg():
            _, client = make_user()
            me = client.get(f'{BASE}/me/').json()
            self.assertEqual({s: v['passMark'] for s, v in me['thresholds'].items()},
                             {'listening': 10, 'reading': 10, 'writing': 30, 'speaking': 30})
            ex = Exam(self, client)
            self.assertFalse(ex.auto('reading', 9).json()['passed'])
            self.assertTrue(ex.auto('reading', 10).json()['passed'])
            self.assertFalse(ex.speaking(29).json()['passed'])
            self.assertTrue(ex.speaking(30).json()['passed'])

    def test_number_of_levels_follows_the_configuration(self):
        with self._cfg():
            _, client = make_user()
            Exam(self, client).pass_all()
            Exam(self, client).pass_all()
            me = client.get(f'{BASE}/me/').json()
            self.assertEqual((me['currentLevel'], me['maxLevel'], me['atTopLevel']), (3, 3, True))

    def test_nonsensical_configurations_are_rejected(self):
        bad = [
            {'pass_marks': [20, 15], 'writing_marks': [30, 40], 'speaking_marks': [30, 40]},
            {'pass_marks': [40, 41], 'writing_marks': [30, 40], 'speaking_marks': [30, 40]},
            {'pass_marks': [10, 12], 'writing_marks': [50, 40], 'speaking_marks': [30, 40]},
            {'pass_marks': [10, 12], 'writing_marks': [30], 'speaking_marks': [30, 40]},
            {'pass_marks': [10, 12], 'writing_marks': [30, 40], 'speaking_marks': [30, 140]},
            {'pass_marks': [10, 12], 'writing_marks': [30, 40], 'speaking_marks': [30, 40], 'labels': ['A', 'B']},
        ]
        for kw in bad:
            with self._cfg(**kw), self.assertRaises(ValueError, msg=kw):
                get_config()


class DatabaseGuaranteeTests(TestCase):
    def test_database_allows_only_one_open_mock_per_user(self):
        from django.db import IntegrityError, transaction
        user, client = make_user()
        client.post(f'{BASE}/mock/start/', {}, format='json')
        with self.assertRaises(IntegrityError), transaction.atomic():
            MockAttempt.objects.create(user=user, level=1, mock_id='x', level_before=1)

    def test_starting_twice_returns_the_same_open_mock(self):
        _, client = make_user()
        a = client.post(f'{BASE}/mock/start/', {}, format='json').json()
        b = client.post(f'{BASE}/mock/start/', {}, format='json').json()
        self.assertEqual(a['id'], b['id'])
