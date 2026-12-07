"""SpeakUz Telegram bot: daily word, speaking questions answered by voice, streak reminders.

Run with `python manage.py run_telegram_bot` (long polling, no public URL needed).
Needs TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME in the environment.
"""
import html
import json
import logging
import os
import random
import urllib.error
import urllib.request
from datetime import timedelta

from django.db import transaction
from django.utils import timezone

from ai_engine.services import AIServiceError, GeminiService
from speaking.mock_bank import PART1_TOPICS, PART2_CARDS
from speaking.models import SpeakingSession
from . import progress
from .models import TelegramChat, TelegramLinkCode
from .words import word_of_the_day

logger = logging.getLogger(__name__)

LINK_CODE_TTL = timedelta(hours=24)
MAX_VOICE_SECONDS = 120
MAX_VOICE_BYTES = 2_500_000

BTN_QUESTION = '🎤 Savol'
BTN_WORD = "📘 Kun so'zi"
BTN_STATS = '📊 Natijam'
KEYBOARD = {
    'keyboard': [[{'text': BTN_QUESTION}, {'text': BTN_WORD}], [{'text': BTN_STATS}]],
    'resize_keyboard': True,
}

QUESTIONS = [q for t in PART1_TOPICS for q in t['questions']] + [q for c in PART2_CARDS for q in c['part3']]


class TelegramAPI:
    def __init__(self, token: str):
        self.base = f'https://api.telegram.org/bot{token}'
        self.file_base = f'https://api.telegram.org/file/bot{token}'

    def call(self, method: str, timeout: int = 35, **params):
        req = urllib.request.Request(
            f'{self.base}/{method}',
            data=json.dumps(params).encode(),
            headers={'Content-Type': 'application/json'},
        )
        with urllib.request.urlopen(req, timeout=timeout) as res:
            body = json.loads(res.read())
        if not body.get('ok'):
            raise RuntimeError(body.get('description', 'Telegram error'))
        return body['result']

    def send(self, chat_id: int, text: str, keyboard: bool = True):
        params = {'chat_id': chat_id, 'text': text, 'parse_mode': 'HTML', 'disable_web_page_preview': True}
        if keyboard:
            params['reply_markup'] = KEYBOARD
        return self.call('sendMessage', **params)

    def download(self, file_id: str) -> bytes:
        info = self.call('getFile', file_id=file_id)
        with urllib.request.urlopen(f"{self.file_base}/{info['file_path']}", timeout=60) as res:
            return res.read(MAX_VOICE_BYTES + 1)


# --- Message texts --------------------------------------------------------------

def word_text(day=None) -> str:
    word, uz, example = word_of_the_day(day or timezone.localdate())
    return (
        f"📘 <b>Kun so'zi:</b> <b>{html.escape(word)}</b> — {html.escape(uz)}\n"
        f"<i>{html.escape(example)}</i>\n\n"
        "Shu so'z bilan o'zingiz gap tuzib, ovozli xabar yuboring 🎤"
    )


def stats_text(chat: TelegramChat) -> str:
    if not chat.user:
        return ("📊 Natijalaringizni ko'rish uchun SpeakUz AI saytida <b>Settings → Telegram</b> bo'limidan "
                "botni akkauntingizga ulang.")
    p = progress.user_progress(chat.user)
    fire = '🔥' if p['streak'] else '💤'
    return (
        f"📊 <b>{html.escape(progress.display_name(chat.user))}</b>\n"
        f"⭐ Daraja: <b>{p['level']}</b> ({p['xp']} XP)\n"
        f"{fire} Streak: <b>{p['streak']} kun</b> (eng yaxshi: {p['bestStreak']})\n"
        f"📅 Bu hafta: <b>{p['weekXp']} XP</b>\n"
        f"🎙 Suhbatlar: {p['counts']['speaking']} · ✍️ Insholar: {p['counts']['writing']} · 🎓 Imtihonlar: {p['counts']['exam']}"
    )


def feedback_text(r: dict) -> str:
    lines = [f"🎯 <b>Ball: {r['score']}/100</b>" + (f" · daraja ≈ <b>{r['cefrLevel']}</b>" if r.get('cefrLevel') else '')]
    if r['transcript']:
        lines.append(f"\n🗣 <b>Siz aytdingiz:</b>\n<i>{html.escape(r['transcript'])}</i>")
    if r['pronunciation']:
        lines.append(f"\n🔊 <b>Talaffuz:</b> {html.escape(r['pronunciation'])}")
    if r['grammar']:
        lines.append(f"📝 <b>Grammatika:</b> {html.escape(r['grammar'])}")
    if r['improved']:
        lines.append(f"\n✅ <b>Yaxshiroq variant:</b>\n{html.escape(r['improved'])}")
    if r['explanationUz']:
        lines.append(f"\n🇺🇿 {html.escape(r['explanationUz'])}")
    lines.append(f"\nYana mashq qilish uchun «{BTN_QUESTION}» tugmasini bosing.")
    return '\n'.join(lines)


HELP = (
    "👋 <b>SpeakUz AI bot</b> — har kuni ingliz tilida gapirishni mashq qiling.\n\n"
    f"{BTN_QUESTION} — savol olasiz, ovozli xabar bilan javob berasiz, AI baholaydi\n"
    f"{BTN_WORD} — har kuni yangi so'z\n"
    f"{BTN_STATS} — XP, daraja va streak\n"
    "/reminders — kunlik eslatmani yoqish/o'chirish\n\n"
    "Istalgan paytda shunchaki ovozli xabar yuborishingiz ham mumkin 🎤"
)


# --- Update handling ------------------------------------------------------------

def _chat_for(message) -> TelegramChat:
    frm = message.get('from') or {}
    chat, _ = TelegramChat.objects.get_or_create(chat_id=message['chat']['id'])
    first, uname = (frm.get('first_name') or '')[:100], (frm.get('username') or '')[:64]
    if (chat.first_name, chat.tg_username) != (first, uname):
        chat.first_name, chat.tg_username = first, uname
        chat.save(update_fields=['first_name', 'tg_username'])
    return chat


@transaction.atomic
def link_account(chat: TelegramChat, code: str) -> str:
    link = TelegramLinkCode.objects.select_related('user').filter(code=code).first()
    if not link or link.created_at < timezone.now() - LINK_CODE_TTL:
        return "⚠️ Havola eskirgan. Saytdan yangi havola oling (Settings → Telegram)."
    TelegramChat.objects.filter(user=link.user).exclude(pk=chat.pk).update(user=None)
    chat.user = link.user
    chat.save(update_fields=['user'])
    link.delete()
    return (f"✅ Akkaunt ulandi: <b>{html.escape(progress.display_name(link.user))}</b>\n"
            "Endi bu yerdagi mashqlaringiz ham XP va streak'ga qo'shiladi.")


def ask_question(api: TelegramAPI, chat: TelegramChat):
    q = random.choice(QUESTIONS)
    chat.current_question = q
    chat.save(update_fields=['current_question'])
    api.send(chat.chat_id, f"🎤 <b>Savol:</b>\n{html.escape(q)}\n\nOvozli xabar bilan javob bering (30–90 soniya).")


def handle_voice(api: TelegramAPI, chat: TelegramChat, voice: dict, gemini: GeminiService):
    if voice.get('duration', 0) > MAX_VOICE_SECONDS:
        api.send(chat.chat_id, '⏱ Ovozli xabar 2 daqiqadan oshmasin.')
        return
    question = chat.current_question or 'Tell me about your day.'
    api.call('sendChatAction', chat_id=chat.chat_id, action='typing')
    audio = api.download(voice['file_id'])
    if len(audio) > MAX_VOICE_BYTES:
        api.send(chat.chat_id, '⚠️ Fayl juda katta.')
        return
    try:
        result = gemini.evaluate_voice_answer(audio, voice.get('mime_type') or 'audio/ogg', question)
    except AIServiceError as exc:
        msg = ('⏳ AI limiti vaqtincha tugadi, birozdan keyin qayta urinib ko\'ring.'
               if exc.quota or exc.busy else "⚠️ Baholab bo'lmadi, qayta urinib ko'ring.")
        api.send(chat.chat_id, msg)
        return
    if chat.user:
        SpeakingSession.objects.create(
            user=chat.user, topic='Telegram voice', level=chat.user.cefr_level,
            score=result['score'], word_count=len(result['transcript'].split()),
        )
    chat.current_question = ''
    chat.save(update_fields=['current_question'])
    api.send(chat.chat_id, feedback_text(result))


def handle_update(api: TelegramAPI, update: dict, gemini: GeminiService):
    message = update.get('message')
    if not message or message.get('chat', {}).get('type') != 'private':
        return
    chat = _chat_for(message)
    text = (message.get('text') or '').strip()

    if message.get('voice') or message.get('audio'):
        handle_voice(api, chat, message.get('voice') or message['audio'], gemini)
    elif text.startswith('/start'):
        code = text[6:].strip()
        if code:
            api.send(chat.chat_id, link_account(chat, code))
        api.send(chat.chat_id, HELP)
        api.send(chat.chat_id, word_text())
    elif text in (BTN_QUESTION, '/question'):
        ask_question(api, chat)
    elif text in (BTN_WORD, '/word'):
        api.send(chat.chat_id, word_text())
    elif text in (BTN_STATS, '/stats'):
        api.send(chat.chat_id, stats_text(chat))
    elif text == '/reminders':
        chat.reminders = not chat.reminders
        chat.save(update_fields=['reminders'])
        api.send(chat.chat_id, '🔔 Kunlik eslatma yoqildi.' if chat.reminders else "🔕 Kunlik eslatma o'chirildi.")
    else:
        api.send(chat.chat_id, HELP)


# --- Scheduled messages ---------------------------------------------------------

def reminder_hour() -> int:
    try:
        return max(0, min(23, int(os.environ.get('TELEGRAM_REMINDER_HOUR', '19'))))
    except ValueError:
        return 19


def daily_text(chat: TelegramChat) -> str:
    text = word_text()
    if chat.user:
        p = progress.user_progress(chat.user)
        if not p['practisedToday']:
            if p['streak']:
                text = (f"🔥 <b>{p['streak']} kunlik streak</b> yo'qolmasin! Bugun hali mashq qilmadingiz — "
                        f"5 daqiqa yetarli.\n\n") + text
            else:
                text = "👋 Bugun 5 daqiqa mashq qilib, yangi streak boshlang!\n\n" + text
    return text


def weekly_text(chat: TelegramChat) -> str:
    return "🗓 <b>Haftalik hisobot</b>\n\n" + stats_text(chat) + "\n\nYangi haftada ham davom eting! 💪"


def run_due_jobs(api: TelegramAPI, now=None) -> int:
    """Send the daily reminder (and on Sundays the weekly report) once per chat per day."""
    now = timezone.localtime(now)
    if now.hour < reminder_hour():
        return 0
    today = now.date()
    sent = 0
    for chat in TelegramChat.objects.filter(reminders=True).exclude(last_daily=today).select_related('user'):
        try:
            api.send(chat.chat_id, daily_text(chat))
            if today.weekday() == 6 and chat.user and chat.last_weekly != today:
                api.send(chat.chat_id, weekly_text(chat))
                chat.last_weekly = today
            sent += 1
        except (RuntimeError, urllib.error.URLError) as exc:
            logger.warning('Reminder to %s failed: %s', chat.chat_id, exc)
            if 'blocked' in str(exc).lower():
                chat.reminders = False
        chat.last_daily = today
        chat.save(update_fields=['last_daily', 'last_weekly', 'reminders'])
    return sent
