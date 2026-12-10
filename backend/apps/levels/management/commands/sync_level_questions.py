"""Load / refresh the built-in question bank: python manage.py sync_level_questions"""
from django.core.management.base import BaseCommand

from levels.loader import sync_question_bank


class Command(BaseCommand):
    help = 'Create or update the level exam questions from levels/question_bank.py'

    def handle(self, *args, **options):
        created, updated = sync_question_bank()
        self.stdout.write(self.style.SUCCESS(f'{created} questions created, {updated} updated'))
