"""The real mock exam content (see mock_content/<id>/) and the automatic marking of Listening and Reading.

Nothing here is invented: questions, images and the answer key are copied from the source PDF of
the mock (Successors Mock 8, kept under mock_content/successors-mock-8/source/). Writing and Speaking
use the mock's own sample answers as the reference for the AI examiner.

The answer key and the sample answers never leave the server while a skill is being taken.
"""
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

from django.conf import settings

DEFAULT_MOCK_ID = 'successors-mock-8'
AUDIO_EXTENSIONS = ('.mp3', '.m4a', '.ogg', '.wav', '.aac', '.opus')
CONTENT_TYPES = {
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
    '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
    '.aac': 'audio/aac', '.opus': 'audio/ogg',
}


def content_root() -> Path:
    override = getattr(settings, 'LEVEL_MOCK_CONTENT_DIR', None)
    return Path(override) if override else Path(__file__).resolve().parent / 'mock_content'


def mock_id() -> str:
    return getattr(settings, 'LEVEL_MOCK_ID', DEFAULT_MOCK_ID)


def _dir(mid: Optional[str] = None) -> Path:
    return content_root() / (mid or mock_id())


@lru_cache(maxsize=8)
def _load(path: str, mtime: float) -> Dict[str, Any]:  # mtime is part of the cache key
    return json.loads(Path(path).read_text(encoding='utf-8'))


def _json(name: str, mid: Optional[str] = None) -> Dict[str, Any]:
    path = _dir(mid) / name
    return _load(str(path), path.stat().st_mtime)


def exam() -> Dict[str, Any]:
    return _json('exam.json')


def answer_key() -> Dict[str, Dict[str, List[str]]]:
    return _json('answer_key.json')


def model_answers() -> Dict[str, Dict[str, str]]:
    return _json('model_answers.json')


# ----------------------------------------------------------------- files


def audio_file(part_audio: str) -> Optional[Path]:
    """The recording for a part (e.g. 'part3'): audio/part3.<ext>, if the file exists and is not empty."""
    for ext in AUDIO_EXTENSIONS:
        path = _dir() / 'audio' / f'{part_audio}{ext}'
        if path.is_file() and path.stat().st_size > 0:
            return path
    return None


def image_file(name: str) -> Optional[Path]:
    """Only images referenced by exam.json can be served (no path tricks)."""
    if name not in referenced_images():
        return None
    path = _dir() / 'images' / name
    return path if path.is_file() else None


def referenced_images() -> set:
    e = exam()
    names = set()
    for part in e['listening']['parts']:
        if part.get('image'):
            names.add(part['image'])
    for task in e['speaking']['tasks']:
        names.update(task.get('images', []))
    return names


def listening_audio_status() -> Dict[str, bool]:
    return {p['audio']: audio_file(p['audio']) is not None for p in exam()['listening']['parts']}


def listening_available() -> bool:
    return all(listening_audio_status().values())


# ----------------------------------------------------------------- public view of a skill


def skill_payload(skill: str) -> Dict[str, Any]:
    """The skill as shown to the learner (the exam files contain no answers)."""
    data = json.loads(json.dumps(exam()[skill]))  # deep copy
    if skill == 'listening':
        status = listening_audio_status()
        for part in data['parts']:
            part['audioAvailable'] = status[part['audio']]
            part['audioUrl'] = f"/api/v1/levels/mock/audio/{part['audio']}/"
            if part.get('image'):
                part['imageUrl'] = f"/api/v1/levels/mock/image/{part['image']}/"
    if skill == 'speaking':
        for task in data['tasks']:
            task['imageUrls'] = [f'/api/v1/levels/mock/image/{n}/' for n in task.get('images', [])]
    return data


def question_numbers(skill: str) -> List[int]:
    return [q['n'] for part in exam()[skill]['parts'] for q in part['questions']]


# ----------------------------------------------------------------- marking (Listening / Reading)

_NORMALISE = re.compile(r'[^a-z0-9]+')


def normalise(value: Any) -> str:
    """Case, spaces, hyphens and punctuation do not matter in gap-fills ('T-shirts' == 't shirts')."""
    return _NORMALISE.sub('', str(value).strip().lower())


def is_correct(accepted: List[str], given: Any) -> bool:
    if given is None or not str(given).strip():
        return False
    given = normalise(given)
    return any(given == normalise(a) for a in accepted)


PART_TIPS = {
    'mc': 'Read the question first, then listen/read for the exact idea; eliminate options that are only partly true.',
    'gap': 'Check the word type (noun, number, adjective) before you choose; spell every word correctly.',
    'match': 'Underline the key idea of each text or speaker, then compare it with the options; each option is used once.',
}


def mark(skill: str, answers: Dict[str, Any], reveal: bool) -> Dict[str, Any]:
    """Mark a Listening/Reading submission. Returns the score and a per-question/per-part review.

    `reveal` includes the correct answers (only when the learner may see them).
    """
    key = answer_key()[skill]
    score, parts, review, weak_parts = 0, [], [], []
    for part in exam()[skill]['parts']:
        correct_in_part = 0
        for q in part['questions']:
            n = str(q['n'])
            given = answers.get(n)
            ok = is_correct(key[n], given)
            correct_in_part += ok
            item = {'n': q['n'], 'part': part['id'], 'correct': ok, 'yourAnswer': given if given not in ('', None) else None}
            if reveal:
                item['correctAnswer'] = key[n][0] if q['type'] != 'gap' else ' / '.join(key[n][:2])
            review.append(item)
        score += correct_in_part
        total = len(part['questions'])
        parts.append({'id': part['id'], 'title': part['title'], 'correct': correct_in_part, 'total': total})
        if correct_in_part / total < 0.6:
            kind = part['questions'][0]['type']
            weak_parts.append(f"{part['title']}: {correct_in_part}/{total}. {PART_TIPS[kind]}")
    return {'score': score, 'parts': parts, 'review': review, 'recommendations': weak_parts}


def validate_answers(skill: str, answers: Any) -> Dict[str, str]:
    """Accept only {question number: short text} for real questions; everything else is rejected."""
    if not isinstance(answers, dict):
        raise ValueError('answers must be an object of question number to answer')
    valid = {str(n) for n in question_numbers(skill)}
    clean: Dict[str, str] = {}
    for k, v in answers.items():
        if str(k) not in valid:
            raise ValueError(f'question {k} is not part of this exam')
        if v is None:
            continue
        if not isinstance(v, str) or len(v) > 80:
            raise ValueError('each answer must be a short text')
        if v.strip():
            clean[str(k)] = v.strip()
    return clean
