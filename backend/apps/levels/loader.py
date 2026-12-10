import random

from .models import ExamQuestion
from .question_bank import BANK


def sync_question_bank(model=ExamQuestion):
    """Idempotent: matches questions by (level, text). Options are shuffled with a
    fixed seed so the stored correct position is spread across 0-3."""
    created = updated = 0
    for level, entries in BANK.items():
        for n, (skill, text, correct, wrong) in enumerate(entries):
            options = [correct, *wrong]
            random.Random(f'{level}-{n}').shuffle(options)
            _, was_created = model.objects.update_or_create(
                level=level, text=text,
                defaults={'skill': skill, 'options': options, 'correct_index': options.index(correct), 'is_active': True},
            )
            created += was_created
            updated += not was_created
    return created, updated
