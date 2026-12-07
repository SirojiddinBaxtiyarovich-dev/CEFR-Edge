"""Gamification, classrooms and Telegram bot tests (Telegram and Gemini are faked)."""
import os
from datetime import date, datetime, timedelta
from unittest import mock

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import User
from evaluations.models import WritingEvaluation
from speaking.models import MockExam, SpeakingSession
from . import progress, telegram_bot
from .models import Classroom, TelegramChat, TelegramLinkCode


def make_user(name, **kw):
    return User.objects.create_user(username=name, password='very-secret-pass-1', first_name=name.title(), **kw)


def speak(user, score=80, days_ago=0):
    s = SpeakingSession.objects.create(user=user, topic='t', level='B1', score=score, word_count=5)
    SpeakingSession.objects.filter(pk=s.pk).update(created_at=timezone.now() - timedelta(days=days_ago))
    return s


class ProgressTests(TestCase):
    def test_streak_counts_back_from_yesterday(self):
        today = date(2026, 12, 7)
        days = {today - timedelta(days=i) for i in (1, 2, 3)} | {today - timedelta(days=10)}
        self.assertEqual(progress.streak_from_days(days, today), {'current': 3, 'best': 3, 'practisedToday': False})
        self.assertEqual(progress.streak_from_days(days | {today}, today)['current'], 4)
        self.assertEqual(progress.streak_from_days({today - timedelta(days=2)}, today)['current'], 0)

    def test_levels(self):
        self.assertEqual(progress.level_for(0)['level'], 1)
        self.assertEqual(progress.level_for(49)['level'], 1)
        self.assertEqual(progress.level_for(50), {'level': 2, 'levelStartXp': 50, 'nextLevelXp': 200})

    def test_user_progress_and_badges(self):
        u = make_user('aziza')
        speak(u, 80)
        speak(u, 60, days_ago=1)
        WritingEvaluation.objects.create(user=u, essay_text='x', grammar_score=1, vocabulary_score=1,
                                         coherence_score=1, cefr_level='B1', overall_score=70)
        MockExam.objects.create(user=u, band=6.5, cefr_level='B2', fluency=6, lexical=6, grammar=6, pronunciation=7)
        p = progress.user_progress(u)
        self.assertEqual(p['xp'], (10 + 4) + (10 + 3) + (25 + 7) + (60 + 32))
        self.assertEqual(p['streak'], 2)
        self.assertTrue(p['practisedToday'])
        earned = {b['id'] for b in p['badges'] if b['earned']}
        self.assertEqual(earned, {'first_step', 'examinee', 'band6'})


class CommunityApiTests(TestCase):
    def setUp(self):
        self.teacher = make_user('teacher')
        self.student = make_user('student')
        self.other = make_user('other')
        self.c = APIClient()

    def as_(self, user):
        self.c.force_authenticate(user)
        return self.c

    def test_requires_login(self):
        self.assertEqual(APIClient().get('/api/v1/community/progress/').status_code, 401)

    def test_history_shapes(self):
        speak(self.student, 80)
        speak(self.student, 60, days_ago=8)
        MockExam.objects.create(user=self.student, band=6, cefr_level='B2', fluency=6, lexical=6, grammar=6, pronunciation=6)
        h = self.as_(self.student).get('/api/v1/community/history/').json()
        self.assertEqual(len(h['heatmap']), 84)
        self.assertEqual(h['heatmap'][-1]['count'], 2)  # a session and an exam today
        self.assertEqual(len(h['weeks']), 8)
        self.assertEqual(h['weeks'][-1]['speakingAvg'], 80)
        self.assertEqual(h['exams'][0]['band'], 6.0)
        self.assertEqual(h['recent'][0]['type'], 'exam')

    def test_leaderboard_ranks_by_weekly_xp(self):
        speak(self.student, 100)
        speak(self.student, 100)
        speak(self.other, 50)
        body = self.as_(self.teacher).get('/api/v1/community/leaderboard/').json()
        self.assertEqual([r['name'] for r in body['top']], ['Student', 'Other'])
        self.assertEqual(body['me']['rank'], None)

    def test_class_flow(self):
        t = self.as_(self.teacher)
        cls = t.post('/api/v1/community/classes/', {'name': 'IELTS 7+ guruh'}, format='json').json()
        self.assertEqual(len(cls['code']), 6)
        # a student joins with the code (case-insensitive)
        s = self.as_(self.student)
        r = s.post('/api/v1/community/classes/join/', {'code': cls['code'].lower()}, format='json')
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(r.json()['code'])  # students do not see the code
        self.assertEqual(s.post('/api/v1/community/classes/join/', {'code': 'NOPE00'}, format='json').status_code, 404)
        # teacher sets homework, student does it
        t = self.as_(self.teacher)
        a = t.post(f"/api/v1/community/classes/{cls['id']}/assignments/",
                   {'title': 'Talk about your city', 'kind': 'speaking', 'dueDate': '2026-12-20'}, format='json')
        self.assertEqual(a.status_code, 201, a.content)
        speak(self.student, 90)
        detail = t.get(f"/api/v1/community/classes/{cls['id']}/").json()
        self.assertEqual(detail['studentsDetail'][0]['username'], 'student')
        self.assertEqual(detail['assignments'][0]['doneCount'], 1)
        # the student sees the homework as done, outsiders get 404
        sd = self.as_(self.student).get(f"/api/v1/community/classes/{cls['id']}/").json()
        self.assertTrue(sd['assignments'][0]['done'])
        self.assertNotIn('studentsDetail', sd)
        self.assertEqual(self.as_(self.other).get(f"/api/v1/community/classes/{cls['id']}/").status_code, 404)
        # teacher removes the student
        r = self.as_(self.teacher).post(f"/api/v1/community/classes/{cls['id']}/remove/", {'username': 'student'}, format='json')
        self.assertEqual(r.status_code, 204)
        self.assertEqual(Classroom.objects.get().memberships.count(), 0)

    def test_class_validation(self):
        t = self.as_(self.teacher)
        self.assertEqual(t.post('/api/v1/community/classes/', {'name': 'x'}, format='json').status_code, 400)
        cid = t.post('/api/v1/community/classes/', {'name': 'Group'}, format='json').json()['id']
        bad = t.post(f'/api/v1/community/classes/{cid}/assignments/', {'title': 'Hi there', 'kind': 'dance'}, format='json')
        self.assertEqual(bad.status_code, 400)
        # only the teacher can add homework
        s = self.as_(self.student).post(f'/api/v1/community/classes/{cid}/assignments/', {'title': 'Hi', 'kind': 'speaking'}, format='json')
        self.assertEqual(s.status_code, 404)

    @mock.patch.dict(os.environ, {'TELEGRAM_BOT_TOKEN': 'x', 'TELEGRAM_BOT_USERNAME': 'SpeakUzBot'})
    def test_telegram_link(self):
        r = self.as_(self.student).post('/api/v1/community/telegram/').json()
        self.assertTrue(r['link'].startswith('https://t.me/SpeakUzBot?start='))
        self.assertFalse(r['linked'])

    @mock.patch.dict(os.environ, {'TELEGRAM_BOT_TOKEN': '', 'TELEGRAM_BOT_USERNAME': ''})
    def test_telegram_link_unconfigured(self):
        self.assertEqual(self.as_(self.student).post('/api/v1/community/telegram/').status_code, 503)


class FakeAPI:
    def __init__(self):
        self.sent = []

    def send(self, chat_id, text, keyboard=True):
        self.sent.append((chat_id, text))

    def call(self, method, **params):
        return {}

    def download(self, file_id):
        return b'OggS-fake'


def msg(text=None, voice=None, chat_id=42):
    m = {'chat': {'id': chat_id, 'type': 'private'}, 'from': {'first_name': 'Aziza', 'username': 'aziza_uz'}}
    if text is not None:
        m['text'] = text
    if voice:
        m['voice'] = voice
    return {'update_id': 1, 'message': m}


class TelegramBotTests(TestCase):
    def setUp(self):
        self.api = FakeAPI()
        self.gemini = mock.Mock()
        self.user = make_user('aziza', cefr_level='B1')

    def test_start_with_code_links_account(self):
        code = TelegramLinkCode.issue(self.user)
        telegram_bot.handle_update(self.api, msg(f'/start {code.code}'), self.gemini)
        chat = TelegramChat.objects.get(chat_id=42)
        self.assertEqual(chat.user, self.user)
        self.assertIn('Akkaunt ulandi', self.api.sent[0][1])
        self.assertFalse(TelegramLinkCode.objects.exists())  # one-time

    def test_expired_code_is_rejected(self):
        code = TelegramLinkCode.issue(self.user)
        TelegramLinkCode.objects.filter(pk=code.pk).update(created_at=timezone.now() - timedelta(days=2))
        telegram_bot.handle_update(self.api, msg(f'/start {code.code}'), self.gemini)
        self.assertIsNone(TelegramChat.objects.get(chat_id=42).user)
        self.assertIn('eskirgan', self.api.sent[0][1])

    def test_question_then_voice_is_scored_and_saved(self):
        TelegramChat.objects.create(chat_id=42, user=self.user)
        telegram_bot.handle_update(self.api, msg('🎤 Savol'), self.gemini)
        question = TelegramChat.objects.get(chat_id=42).current_question
        self.assertTrue(question)
        self.gemini.evaluate_voice_answer.return_value = {
            'transcript': 'I am from Fergana', 'score': 77, 'cefrLevel': 'B1', 'pronunciation': 'Clear.',
            'grammar': 'Good.', 'improved': "I'm from Fergana, a green city.", 'explanationUz': 'Yaxshi!',
        }
        telegram_bot.handle_update(self.api, msg(voice={'file_id': 'f', 'duration': 12, 'mime_type': 'audio/ogg'}), self.gemini)
        self.assertEqual(self.gemini.evaluate_voice_answer.call_args[0][2], question)
        self.assertIn('77/100', self.api.sent[-1][1])
        self.assertEqual(SpeakingSession.objects.get(user=self.user).score, 77)

    def test_long_voice_is_refused(self):
        telegram_bot.handle_update(self.api, msg(voice={'file_id': 'f', 'duration': 500}), self.gemini)
        self.gemini.evaluate_voice_answer.assert_not_called()

    def test_quota_error_message(self):
        from ai_engine.services import AIServiceError
        self.gemini.evaluate_voice_answer.side_effect = AIServiceError('x', busy=True, quota=True)
        telegram_bot.handle_update(self.api, msg(voice={'file_id': 'f', 'duration': 5}), self.gemini)
        self.assertIn('limiti', self.api.sent[-1][1])

    def test_group_chats_are_ignored(self):
        upd = msg('/start')
        upd['message']['chat']['type'] = 'group'
        telegram_bot.handle_update(self.api, upd, self.gemini)
        self.assertEqual(self.api.sent, [])

    def test_daily_reminders_once_per_day_with_streak(self):
        TelegramChat.objects.create(chat_id=1, user=self.user)
        TelegramChat.objects.create(chat_id=2, reminders=False)
        speak(self.user, days_ago=1)
        evening = timezone.make_aware(datetime(2026, 12, 9, 20, 0))  # a Wednesday
        with mock.patch.object(telegram_bot.timezone, 'localdate', return_value=evening.date()), \
             mock.patch.object(progress.timezone, 'localdate', return_value=evening.date()):
            self.assertEqual(telegram_bot.run_due_jobs(self.api, now=evening), 1)
            self.assertEqual(telegram_bot.run_due_jobs(self.api, now=evening), 0)
        self.assertEqual(len(self.api.sent), 1)
        morning = timezone.make_aware(datetime(2026, 12, 10, 8, 0))
        self.assertEqual(telegram_bot.run_due_jobs(self.api, now=morning), 0)  # before reminder hour
