from django.core.management.base import BaseCommand, CommandError

from grammar.content import ContentError, load_exercises, read_content
from grammar.models import GrammarExercise


class Command(BaseCommand):
    help = ('Load the grammar exercises from apps/grammar/content into the database. '
            'Existing exercises (and their admin edits) are kept unless --overwrite is given.')

    def add_arguments(self, parser):
        parser.add_argument('--overwrite', action='store_true', help='Reset existing exercises to the file content')
        parser.add_argument('--check', action='store_true', help='Only validate the content files, change nothing')

    def handle(self, *args, overwrite=False, check=False, **options):
        try:
            if check:
                count = sum(1 for _ in read_content())
                self.stdout.write(self.style.SUCCESS(f'Grammar exercises OK: {count}.'))
                return
            created, updated = load_exercises(GrammarExercise, overwrite=overwrite)
        except ContentError as exc:
            raise CommandError(f'Grammar content has problems:\n{exc}')
        self.stdout.write(self.style.SUCCESS(f'Grammar exercises: {created} created, {updated} updated.'))
