"""Seed the grammar exercises from apps/grammar/content/<level>/<lesson-id>.json.

Each file holds {"lessonId": ..., "practice": [...], "assessment": [...]}. Loading never
touches an exercise that is already in the database unless `overwrite` is set, so edits
made in the admin survive deploys.
"""
import json
from pathlib import Path
from typing import Iterator, List, Tuple

from .checker import TYPES, validate_exercise

CONTENT_DIR = Path(__file__).resolve().parent / 'content'
SECTIONS = ('practice', 'assessment')
# A bundled lesson needs at least this many exercises; practice uses every exercise type
MINIMUM = {'practice': 7, 'assessment': 8}


class ContentError(Exception):
    pass


def read_content(root: Path = CONTENT_DIR) -> Iterator[Tuple[str, str, int, dict]]:
    """(lesson_id, section, position, exercise) for every exercise; raises on bad content."""
    problems: List[str] = []
    found = []
    for path in sorted(root.glob('*/*.json')):
        try:
            doc = json.loads(path.read_text(encoding='utf-8'))
        except ValueError as exc:
            problems.append(f'{path.name}: invalid JSON ({exc})')
            continue
        lesson_id = path.stem
        if doc.get('lessonId') != lesson_id or not lesson_id.startswith(path.parent.name + '-'):
            problems.append(f'{path.name}: "lessonId" must equal the file name and start with its folder')
            continue
        seen = set()
        for section in SECTIONS:
            if not isinstance(doc.get(section), list) or len(doc[section]) < MINIMUM[section]:
                problems.append(f'{lesson_id}: "{section}" needs {MINIMUM[section]}+ exercises')
            for position, ex in enumerate(doc.get(section) or []):
                for p in validate_exercise(ex):
                    problems.append(f'{lesson_id} {section}[{position}]: {p}')
                if isinstance(ex, dict):
                    if ex.get('id') in seen:
                        problems.append(f'{lesson_id} {section}[{position}]: duplicate id {ex.get("id")!r}')
                    seen.add(ex.get('id'))
                found.append((lesson_id, section, position, ex))
        missing = set(TYPES) - {ex.get('type') for ex in doc.get('practice') or [] if isinstance(ex, dict)}
        if missing:
            problems.append(f'{lesson_id}: practice should use every exercise type; missing: {", ".join(sorted(missing))}')
    if problems:
        raise ContentError('\n'.join(problems))
    return iter(found)


def load_exercises(model, overwrite: bool = False, root: Path = CONTENT_DIR) -> Tuple[int, int]:
    """Create the missing exercises (and with `overwrite`, reset existing ones). Returns (created, updated).

    `model` is GrammarExercise, or its historical version inside a data migration (which has
    no custom save(), so the derived columns are filled in here).
    """
    created = updated = 0
    for lesson_id, section, position, ex in read_content(root):
        values = {
            'level': lesson_id[:2].upper(), 'section': section, 'position': position,
            'type': ex['type'], 'data': ex, 'is_active': True,
        }
        row = model.objects.filter(lesson_id=lesson_id, exercise_id=ex['id']).first()
        if row is None:
            model.objects.create(lesson_id=lesson_id, exercise_id=ex['id'], **values)
            created += 1
        elif overwrite:
            for k, v in values.items():
                setattr(row, k, v)
            row.save()
            updated += 1
    return created, updated
