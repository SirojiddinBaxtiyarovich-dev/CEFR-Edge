"""Run the CEFR Edge Telegram bot with long polling: python manage.py run_telegram_bot"""
import logging
import os
import time
import urllib.error

from django.core.management.base import BaseCommand, CommandError

from ai_engine.services import GeminiService
from community.telegram_bot import TelegramAPI, handle_update, run_due_jobs

logger = logging.getLogger(__name__)


class Command(BaseCommand):
    help = 'Run the CEFR Edge Telegram bot (long polling) with daily reminders'

    def add_arguments(self, parser):
        parser.add_argument('--send-reminders', action='store_true', help='Only send due reminders once and exit (for cron)')

    def handle(self, *args, **opts):
        token = os.environ.get('TELEGRAM_BOT_TOKEN')
        if not token:
            raise CommandError('Set TELEGRAM_BOT_TOKEN (and TELEGRAM_BOT_USERNAME) in backend/.env')
        api = TelegramAPI(token)
        if opts['send_reminders']:
            self.stdout.write(f'Sent {run_due_jobs(api)} reminders')
            return

        me = api.call('getMe')
        self.stdout.write(self.style.SUCCESS(f"Bot @{me['username']} is running. Ctrl+C to stop."))
        api.call('setMyCommands', commands=[
            {'command': 'question', 'description': 'Speaking savoli olish'},
            {'command': 'word', 'description': "Kun so'zi"},
            {'command': 'stats', 'description': 'XP, daraja va streak'},
            {'command': 'reminders', 'description': "Eslatmani yoqish/o'chirish"},
        ])
        gemini = GeminiService()
        offset = None
        last_jobs = 0.0
        while True:
            try:
                updates = api.call('getUpdates', timeout=25, offset=offset, allowed_updates=['message'])
                for upd in updates:
                    offset = upd['update_id'] + 1
                    try:
                        handle_update(api, upd, gemini)
                    except Exception:  # one bad update must not stop the bot
                        logger.exception('Failed to handle update %s', upd.get('update_id'))
                if time.monotonic() - last_jobs > 60:
                    last_jobs = time.monotonic()
                    run_due_jobs(api)
            except (urllib.error.URLError, TimeoutError, RuntimeError) as exc:
                logger.warning('Telegram polling error: %s', exc)
                time.sleep(5)
            except KeyboardInterrupt:
                self.stdout.write('Stopped.')
                return
