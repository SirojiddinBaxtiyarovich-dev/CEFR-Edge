"""Grammar Academy: server-side answer checking, progress, completion rules and the AI tutor endpoint."""
import json
from unittest import mock

from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase
from rest_framework.test import APIClient

from accounts.models import User
from ai_engine.services import AIServiceError

from .checker import evaluate, normalize, public_exercise, same_answer, word_diff
from .content import read_content
from .models import GrammarActivity, GrammarExercise, LessonProgress

BASE = '/api/v1/grammar'
LESSON = 'a1-to-be'


def right_answer(ex):
    """The response that the content marks as right."""
    t = ex['type']
    if t == 'mc':
        return ex['answer']
    if t == 'error':
        return ex['wrong']
    if t == 'order':
        return list(ex['words'])
    return ex['answers'][0]


def answers_for(lesson_id, wrong=0):
    """Assessment answers for every question, the first `wrong` of them wrong."""
    rows = GrammarExercise.objects.filter(lesson_id=lesson_id, section='assessment', is_active=True)
    out = {}
    for i, row in enumerate(rows):
        out[row.exercise_id] = 'zzz' if i < wrong and row.type in ('gap', 'correct', 'build', 'translate') else \
            -1 if i < wrong and row.type in ('mc', 'error') else [] if i < wrong else right_answer(row.data)
    return out


class GrammarProgressTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(username='gina', email='gina@example.com', password='x-Passw0rd!')
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def post(self, path, body=None, client=None):
        return (client or self.client).post(f'{BASE}/lessons/{path}', body or {}, format='json')

    def test_login_required_for_progress(self):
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
            self.assertEqual(self.post(f'{bad}/check/', {'exerciseId': 'p1', 'response': 0}).status_code, 404, bad)
        self.assertFalse(LessonProgress.objects.exists())

    def test_invalid_section_is_ignored(self):
        res = self.post(f'{LESSON}/open/', {'section': '<script>'})
        self.assertEqual(res.json()['lastSection'], '')

    # ---- exercises: no answers in the browser ----

    def test_every_lesson_is_seeded(self):
        self.assertEqual(GrammarExercise.objects.values('lesson_id').distinct().count(), 31)
        self.assertTrue(GrammarExercise.objects.filter(section='assessment').exists())

    def test_exercises_carry_no_answers(self):
        res = APIClient().get(f'{BASE}/lessons/{LESSON}/exercises/')
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(len(data['assessment']), 8)
        text = json.dumps(data)
        for key in ('"answer"', '"answers"', '"traps"', '"why"', '"wrong"', '"fix"', '"explainUz"', '"alternatives"'):
            self.assertNotIn(key, text)
        # and no answer text: the right typed answers of the assessment never appear
        for row in GrammarExercise.objects.filter(lesson_id=LESSON, section='assessment', type__in=['build', 'translate']):
            self.assertNotIn(row.data['answers'][0], text)

    def test_order_words_are_shuffled_not_the_answer(self):
        row = GrammarExercise.objects.get(lesson_id=LESSON, exercise_id='t5')
        for _ in range(5):
            words = next(e for e in self.client.get(f'{BASE}/lessons/{LESSON}/exercises/').json()['assessment'] if e['id'] == 't5')['words']
            self.assertEqual(sorted(words), sorted(row.data['words']))
            self.assertNotEqual(words, row.data['words'])

    def test_inactive_exercises_are_hidden(self):
        GrammarExercise.objects.filter(lesson_id=LESSON, exercise_id='p1').update(is_active=False)
        ids = [e['id'] for e in self.client.get(f'{BASE}/lessons/{LESSON}/exercises/').json()['practice']]
        self.assertNotIn('p1', ids)
        self.assertEqual(self.post(f'{LESSON}/check/', {'exerciseId': 'p1', 'response': 1}).status_code, 404)

    def test_unknown_lesson_has_no_exercises(self):
        self.assertEqual(self.client.get(f'{BASE}/lessons/a1-nothing-here/exercises/').status_code, 404)

    # ---- practice ----

    def test_practice_is_marked_by_the_server(self):
        res = self.post(f'{LESSON}/check/', {'exerciseId': 'p2', 'response': 'is', 'first': True}).json()
        self.assertFalse(res['verdict']['correct'])
        self.assertEqual(res['verdict']['expected'], 'We are from Uzbekistan.')
        self.assertIn('ko\'plik', res['verdict']['reason'])  # the trap's explanation
        self.assertTrue(res['verdict']['explainUz'])
        self.assertEqual((res['lesson']['practiceCorrect'], res['lesson']['practiceTotal']), (0, 1))

        res = self.post(f'{LESSON}/check/', {'exerciseId': 'p2', 'response': ' ARE ', 'first': True}).json()
        self.assertTrue(res['verdict']['correct'])
        self.assertEqual((res['lesson']['practiceCorrect'], res['lesson']['practiceTotal']), (1, 2))

    def test_only_first_tries_count_and_daily_history(self):
        self.post(f'{LESSON}/check/', {'exerciseId': 'p1', 'response': 1, 'first': True})
        self.post(f'{LESSON}/check/', {'exerciseId': 'p1', 'response': 0, 'first': True})
        res = self.post(f'{LESSON}/check/', {'exerciseId': 'p1', 'response': 1})  # a retry
        self.assertNotIn('lesson', res.json())
        day = GrammarActivity.objects.get(kind='practice')
        self.assertEqual((day.correct, day.total, day.score), (1, 2, 50))

    def test_mc_verdict_points_at_the_right_option(self):
        v = self.post(f'{LESSON}/check/', {'exerciseId': 'p1', 'response': 0}).json()['verdict']
        self.assertEqual((v['correct'], v['answerIndex']), (False, 1))

    def test_client_cannot_claim_a_result(self):
        # The old contract ({"correct": true}) is not accepted any more
        self.assertEqual(self.post(f'{LESSON}/practice/', {'correct': True}).status_code, 404)
        self.assertEqual(self.post(f'{LESSON}/assessment/', {'correct': 10, 'total': 10}).status_code, 400)
        self.assertFalse(GrammarActivity.objects.filter(kind='assessment').exists())

    def test_assessment_questions_cannot_be_checked_one_by_one(self):
        res = self.post(f'{LESSON}/check/', {'exerciseId': 't1', 'response': 1})
        self.assertEqual(res.status_code, 404)

    def test_check_validation(self):
        for body in [{}, {'exerciseId': 7}, {'exerciseId': '../x'}, {'exerciseId': 'nope'}]:
            self.assertEqual(self.post(f'{LESSON}/check/', body).status_code, 404, body)
        # Odd responses are simply wrong, never a crash
        for response in [None, True, '1', {'a': 1}, ['x'] * 500, 'x' * 10000, -5, 99]:
            res = self.post(f'{LESSON}/check/', {'exerciseId': 'p1', 'response': response})
            self.assertEqual(res.status_code, 200, response)
            self.assertFalse(res.json()['verdict']['correct'])

    def test_demo_learner_can_check_without_saving(self):
        anon = APIClient()
        res = self.post(f'{LESSON}/check/', {'exerciseId': 'p2', 'response': 'are', 'first': True}, client=anon)
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['verdict']['correct'])
        self.assertNotIn('lesson', res.json())
        self.assertFalse(LessonProgress.objects.exists())

    # ---- final assessment ----

    def test_assessment_fail_then_pass_completes_and_keeps_best(self):
        res = self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON, wrong=4)}).json()
        self.assertEqual((res['score'], res['correct'], res['total']), (50, 4, 8))
        self.assertFalse(res['passed'])
        self.assertEqual(res['lesson']['status'], 'in_progress')

        res = self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON)}).json()
        self.assertEqual(res['score'], 100)
        self.assertTrue(res['passed'])
        self.assertTrue(res['newlyCompleted'])
        self.assertEqual(res['lesson']['status'], 'completed')

        # A weaker retake never un-completes the lesson or lowers the best score
        res = self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON, wrong=6)}).json()
        self.assertFalse(res['newlyCompleted'])
        self.assertEqual(res['lesson']['status'], 'completed')
        self.assertEqual((res['lesson']['bestScore'], res['lesson']['lastScore'], res['lesson']['attempts']), (100, 25, 3))
        self.assertEqual(GrammarActivity.objects.filter(kind='assessment').count(), 3)

    def test_failed_attempt_reveals_no_answers(self):
        res = self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON, wrong=8)}).json()
        self.assertFalse(res['passed'])
        self.assertIsNone(res['review'])
        text = json.dumps(res)
        for key in ('"expected"', '"answerIndex"', '"explainUz"', '"reason"'):
            self.assertNotIn(key, text)
        # Per question type only
        self.assertEqual(sum(p['total'] for p in res['parts']), 8)
        self.assertEqual({p['type'] for p in res['parts']}, {'mc', 'gap', 'correct', 'build', 'order', 'translate', 'error'})

    def test_passed_attempt_shows_the_review(self):
        res = self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON, wrong=2)}).json()
        self.assertTrue(res['passed'])
        self.assertEqual(len(res['review']), 8)
        self.assertEqual(sum(not r['verdict']['correct'] for r in res['review']), 2)
        self.assertTrue(all('expected' in r['verdict'] for r in res['review']))

    def test_pass_mark_boundary(self):
        # 6 of 8 = 75% passes; 5 of 8 = 63% does not
        self.assertTrue(self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON, wrong=2)}).json()['passed'])
        self.assertFalse(self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON, wrong=3)}).json()['passed'])

    def test_missing_answers_count_as_wrong(self):
        res = self.post(f'{LESSON}/assessment/', {'answers': {}}).json()
        self.assertEqual((res['score'], res['correct'], res['total']), (0, 0, 8))

    def test_assessment_validation(self):
        for body in [{}, {'answers': [1, 2]}, {'answers': 'all right'}]:
            self.assertEqual(self.post(f'{LESSON}/assessment/', body).status_code, 400, body)
        self.assertEqual(self.post('a1-nothing-here/assessment/', {'answers': {}}).status_code, 404)
        self.assertFalse(GrammarActivity.objects.filter(kind='assessment').exists())

    def test_demo_assessment_is_marked_not_saved(self):
        res = self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON)}, client=APIClient())
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['score'], 100)
        self.assertNotIn('lesson', res.json())
        self.assertFalse(GrammarActivity.objects.exists())

    def test_progress_is_private_per_user(self):
        self.post(f'{LESSON}/assessment/', {'answers': answers_for(LESSON)})
        other = User.objects.create_user(username='olim', email='olim@example.com', password='x-Passw0rd!')
        c = APIClient()
        c.force_authenticate(other)
        self.assertEqual(c.get(f'{BASE}/progress/').json()['lessons'], [])
        mine = self.client.get(f'{BASE}/progress/').json()
        self.assertEqual(len(mine['lessons']), 1)
        self.assertEqual([h['kind'] for h in mine['history']], ['assessment', 'started'])


class CheckerTests(SimpleTestCase):
    """The answer checker: what counts as the same answer."""

    def test_normalisation(self):
        cases = [
            ('She is a doctor.', 'she is a doctor'),
            ('  She   IS a doctor!! ', 'she is a doctor'),
            ('I don’t know', 'i do not know'),
            ('He can’t swim.', 'he cannot swim'),
            ('She won\'t come', 'she will not come'),
            ('“Hello,” she said', 'hello she said'),
            ('Wait — now', 'wait now'),
            ("They're here", 'they are here'),
        ]
        for given, want in cases:
            self.assertEqual(normalize(given), want, given)

    def test_same_answer(self):
        same = [
            ("He's finished", 'He has finished'),
            ("He's tall", 'He is tall'),
            ("If I'd known, I'd have come.", 'If I had known, I would have come'),
            ("I don't like tea", 'I do not like tea.'),
            ('can not', 'cannot'),
        ]
        for a, b in same:
            self.assertTrue(same_answer(a, b), (a, b))
        different = [('She is a doctor', 'She are a doctor'), ("He's tall", 'He was tall'), ('I like tea', 'I like the tea')]
        for a, b in different:
            self.assertFalse(same_answer(a, b), (a, b))

    def test_word_diff_marks_the_wrong_word(self):
        self.assertEqual(word_diff('She are a doctor', 'She is a doctor'),
                         [{'word': 'She', 'ok': True}, {'word': 'are', 'ok': False}, {'word': 'a', 'ok': True}, {'word': 'doctor', 'ok': True}])

    def test_mc_out_of_range_and_bool_are_wrong(self):
        ex = {'id': 'x', 'type': 'mc', 'prompt': 'p', 'options': [{'text': 'a', 'why': 'w'}, {'text': 'b'}], 'answer': 1, 'explainUz': 'e'}
        for r in (True, -1, 5, '1', None):
            v = evaluate(ex, r)
            self.assertFalse(v['correct'], r)
            self.assertEqual(v['given'], '')
        self.assertTrue(evaluate(ex, 1)['correct'])

    def test_public_exercise_hides_answers(self):
        ex = {'id': 'x', 'type': 'gap', 'prompt': 'I ___ here.', 'answers': ['am'], 'hint': 'be',
              'traps': [{'answer': 'is', 'why': 'w'}], 'explainUz': 'e'}
        self.assertEqual(public_exercise(ex), {'id': 'x', 'type': 'gap', 'prompt': 'I ___ here.', 'hint': 'be'})

    def test_bundled_content_is_valid(self):
        self.assertGreater(sum(1 for _ in read_content()), 400)


class ExerciseAdminValidationTests(TestCase):
    def make(self, **data):
        base = {'id': 'n1', 'type': 'gap', 'prompt': 'She ___ a doctor.', 'answers': ['is'], 'explainUz': 'She bilan is.'}
        base.update(data)
        return GrammarExercise(lesson_id=LESSON, section='practice', position=99, data=base)

    def test_good_exercise_saves_with_derived_columns(self):
        ex = self.make()
        ex.full_clean()
        ex.save()
        self.assertEqual((ex.exercise_id, ex.type, ex.level), ('n1', 'gap', 'A1'))

    def test_trap_that_the_checker_accepts_is_rejected(self):
        with self.assertRaises(ValidationError) as ctx:
            self.make(traps=[{'answer': 'IS', 'why': 'no'}]).full_clean()
        self.assertIn('accepted as right', str(ctx.exception))

    def test_broken_exercises_are_rejected(self):
        for data in [{'prompt': 'no gap here'}, {'answers': []}, {'type': 'essay'}, {'explainUz': ''}, {'id': 'p1'}]:
            with self.assertRaises(ValidationError, msg=data):
                self.make(**data).full_clean()

    def test_bad_lesson_id_is_rejected(self):
        ex = self.make()
        ex.lesson_id = 'Lesson 1'
        with self.assertRaises(ValidationError):
            ex.full_clean()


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
