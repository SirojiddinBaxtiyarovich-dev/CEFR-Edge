"""Grammar exercise checking, done on the server so answers never reach the browser.

Typed answers are compared after normalisation, so capitals, extra spaces, curly
apostrophes, final punctuation and unambiguous contractions ("don't" = "do not") never
make a right answer wrong. This was ported from the former src/grammar/check.ts and
must keep marking exactly as it did (see tests.CheckerTests).
"""
import random
import re
from typing import Any, Dict, List, Optional, Set

TYPES = ('mc', 'gap', 'correct', 'build', 'order', 'translate', 'error')
TYPED = ('gap', 'correct', 'build', 'translate')

EXERCISE_LABELS = {
    'mc': 'Multiple choice',
    'gap': 'Fill in the blank',
    'correct': 'Sentence correction',
    'build': 'Sentence construction',
    'order': 'Word order',
    'translate': 'Translation',
    'error': 'Find the error',
}

# Limits on what a learner may send for one exercise
MAX_TEXT = 500
MAX_WORDS = 60

# \w and \b follow JavaScript (ASCII), as in the original checker
_A = re.ASCII
CONTRACTIONS = [
    (re.compile(r"\bcan't\b", _A), 'cannot'),
    (re.compile(r'\bcan not\b', _A), 'cannot'),
    (re.compile(r"\bwon't\b", _A), 'will not'),
    (re.compile(r"\bshan't\b", _A), 'shall not'),
    (re.compile(r"\b(\w+)n't\b", _A), r'\1 not'),
    (re.compile(r"\b(\w+)'m\b", _A), r'\1 am'),
    (re.compile(r"\b(\w+)'re\b", _A), r'\1 are'),
    (re.compile(r"\b(\w+)'ve\b", _A), r'\1 have'),
    (re.compile(r"\b(\w+)'ll\b", _A), r'\1 will'),
]

_SPACES = re.compile(r'\s+')


def normalize(text: str) -> str:
    s = text.lower()
    s = re.sub(r"[‘’ʼ`´]", "'", s)
    s = re.sub(r'[“”"]', '', s)
    s = _SPACES.sub(' ', s).strip()
    s = re.sub(r'[.!?…]+\Z', '', s)
    s = re.sub(r'\s+([,;:!?])', r'\1', s)
    s = re.sub(r'\s*[—–]\s*|\s+-\s+', ' ', s)
    s = re.sub(r'[,;]', '', s).strip()
    for pattern, to in CONTRACTIONS:
        s = pattern.sub(to, s)
    return _SPACES.sub(' ', s).strip()


# "'s" after a pronoun can be "is" or "has", "'d" can be "would" or "had": try each reading,
# independently for every occurrence ("If I'd known, I'd have come" = had … would)
AMBIGUOUS = re.compile(
    r"\b(?:(he|she|it|that|there|what|who|where|here|how)'s|(i|you|he|she|it|we|they|there|who)'d)\b", _A
)
MAX_AMBIGUOUS = 4


def readings(text: str) -> Set[str]:
    """Every way a normalised sentence can be read once ambiguous contractions are expanded."""
    forms = [normalize(text)]
    for _ in range(MAX_AMBIGUOUS):
        if not AMBIGUOUS.search(forms[0]):
            break
        out = []
        for f in forms:
            hit = AMBIGUOUS.search(f)
            if not hit:
                out.append(f)
                continue
            who = hit.group(1) or hit.group(2)
            options = ('is', 'has') if hit.group(1) else ('would', 'had')
            out.extend(f[:hit.start()] + f'{who} {o}' + f[hit.end():] for o in options)
        forms = out
    return set(forms)


def same_answer(a: str, b: str) -> bool:
    """True when the two sentences can mean the same words."""
    return not readings(a).isdisjoint(readings(b))


def word_diff(given: str, expected: str) -> List[Dict[str, Any]]:
    """Mark each word of `given` as matching the expected sentence or not (LCS on words)."""
    a, b = given.split(), expected.split()
    na, nb = [normalize(w) for w in a], [normalize(w) for w in b]
    dp = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) - 1, -1, -1):
        for j in range(len(b) - 1, -1, -1):
            dp[i][j] = dp[i + 1][j + 1] + 1 if na[i] == nb[j] else max(dp[i + 1][j], dp[i][j + 1])
    out, i, j = [], 0, 0
    while i < len(a):
        if j < len(b) and na[i] == nb[j]:
            out.append({'word': a[i], 'ok': True})
            i += 1
            j += 1
        elif j < len(b) and dp[i][j + 1] >= dp[i + 1][j]:
            j += 1
        else:
            out.append({'word': a[i], 'ok': False})
            i += 1
    return out


def _index(r: Any) -> int:
    return r if isinstance(r, int) and not isinstance(r, bool) else -1


def _at(items: list, i: int) -> Optional[Any]:
    return items[i] if 0 <= i < len(items) else None


def clean_response(ex: Dict[str, Any], r: Any) -> Any:
    """What the learner sent, reduced to the shape this exercise takes (anything else = no answer)."""
    if ex['type'] in ('mc', 'error'):
        return _index(r)
    if ex['type'] == 'order':
        if isinstance(r, list) and len(r) <= MAX_WORDS and all(isinstance(w, str) and len(w) <= MAX_TEXT for w in r):
            return r
        return []
    return r[:MAX_TEXT] if isinstance(r, str) else ''


def evaluate(ex: Dict[str, Any], r: Any) -> Dict[str, Any]:
    """Mark one answer. The verdict carries the right answer and the rule, for feedback."""
    r = clean_response(ex, r)
    t = ex['type']
    verdict: Dict[str, Any]
    if t == 'mc':
        correct = r == ex['answer']
        chosen = _at(ex['options'], r) or {}
        verdict = {
            'correct': correct,
            'expected': ex['options'][ex['answer']]['text'],
            'given': chosen.get('text', ''),
            'reason': None if correct else chosen.get('why'),
            'answerIndex': ex['answer'],
        }
    elif t == 'error':
        correct = r == ex['wrong']
        wrong_part = ex['parts'][ex['wrong']]
        given = _at(ex['parts'], r) or ''
        verdict = {
            'correct': correct,
            'expected': f'"{wrong_part}" → "{ex["fix"]}"',
            'given': given,
            'reason': None if correct else
            f'"{given}" bu gapda to\'g\'ri ishlatilgan. Xato boshqa joyda: "{wrong_part}" o\'rniga "{ex["fix"]}" bo\'lishi kerak.',
            'answerIndex': ex['wrong'],
        }
    elif t == 'order':
        given = ' '.join(r)
        accepted = [' '.join(ex['words']), *(ex.get('alternatives') or [])]
        correct = any(same_answer(a, given) for a in accepted)
        verdict = {'correct': correct, 'expected': accepted[0], 'given': given,
                   'diff': None if correct else word_diff(given, accepted[0])}
    else:
        given = r
        correct = any(same_answer(a, given) for a in ex['answers'])
        expected = ex['prompt'].replace('___', ex['answers'][0], 1) if t == 'gap' else ex['answers'][0]
        reason = None
        if not correct:
            reason = next((trap['why'] for trap in ex.get('traps') or [] if same_answer(trap['answer'], given)), None)
        # For a gap the learner types one word or phrase: no word-by-word comparison
        diff = None if correct or t == 'gap' else word_diff(given, ex['answers'][0])
        verdict = {'correct': correct, 'expected': expected, 'given': given, 'reason': reason, 'diff': diff}
    verdict['explainUz'] = ex['explainUz']
    return {k: v for k, v in verdict.items() if v is not None}


def _shuffled_words(words: List[str], rng: random.Random) -> List[str]:
    """The word bank in a random order that is never the answer itself (when that is possible)."""
    out = list(words)
    rng.shuffle(out)
    if out == list(words) and len(set(words)) > 1:
        out = out[1:] + out[:1]
    return out


def public_exercise(ex: Dict[str, Any], rng: Optional[random.Random] = None) -> Dict[str, Any]:
    """The exercise as the learner sees it before answering: no answers, traps or explanations."""
    t = ex['type']
    out: Dict[str, Any] = {'id': ex['id'], 'type': t}
    if t == 'mc':
        out.update(prompt=ex['prompt'], options=[{'text': o['text']} for o in ex['options']])
    elif t in ('gap', 'correct', 'build'):
        out['prompt'] = ex['prompt']
        if t == 'build':
            out['cue'] = ex['cue']
    elif t == 'translate':
        out['uz'] = ex['uz']
    elif t == 'order':
        out['words'] = _shuffled_words(ex['words'], rng or random.Random())
    elif t == 'error':
        out['parts'] = list(ex['parts'])
    if t in ('gap', 'translate') and ex.get('hint'):
        out['hint'] = ex['hint']
    return out


# ---------------------------------------------------------------------------
# Content validation (admin edits and the bundled content files)
# ---------------------------------------------------------------------------

def _str(v: Any) -> bool:
    return isinstance(v, str) and bool(v.strip())


def _str_list(v: Any) -> bool:
    return isinstance(v, list) and bool(v) and all(_str(x) for x in v)


def _int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _traps_ok(t: Any) -> bool:
    return t is None or (isinstance(t, list) and all(isinstance(x, dict) and _str(x.get('answer')) and _str(x.get('why')) for x in t))


def validate_exercise(ex: Any) -> List[str]:
    """Problems with one exercise, in plain words; empty when it is fine.

    Besides the shape, every listed answer must be accepted and every listed wrong answer
    (trap) rejected by the checker itself, so content is tested as learners are marked.
    """
    if not isinstance(ex, dict):
        return ['the exercise must be a JSON object']
    errors: List[str] = []
    err = errors.append
    if not _str(ex.get('id')):
        err('missing "id"')
    t = ex.get('type')
    if t not in TYPES:
        return errors + [f'unknown type {t!r}; use one of: {", ".join(TYPES)}']
    if not _str(ex.get('explainUz')):
        err('missing "explainUz"')

    if t == 'mc':
        options = ex.get('options')
        if not _str(ex.get('prompt')):
            err('missing "prompt"')
        if not isinstance(options, list) or len(options) < 2 or not all(isinstance(o, dict) and _str(o.get('text')) for o in options):
            err('needs 2+ options, each with "text"')
        else:
            answer = ex.get('answer')
            if not _int(answer) or not 0 <= answer < len(options):
                err('"answer" must be the index of the right option')
            for i, o in enumerate(options):
                if i != answer and not _str(o.get('why')):
                    err(f'wrong option {i} ("{o["text"]}") has no "why"')
            if len({o['text'].strip().lower() for o in options}) != len(options):
                err('duplicate options')
    elif t in TYPED:
        if t == 'translate':
            if not _str(ex.get('uz')):
                err('missing "uz"')
        elif not _str(ex.get('prompt')):
            err('missing "prompt"')
        elif t == 'gap' and len(ex['prompt'].split('___')) != 2:
            err('"prompt" needs exactly one ___')
        if t == 'build' and not _str(ex.get('cue')):
            err('missing "cue"')
        if not _str_list(ex.get('answers')):
            err('needs "answers": a list of accepted answers')
        if not _traps_ok(ex.get('traps')):
            err('"traps" must be a list of {"answer", "why"}')
        if t == 'correct' and _str(ex.get('prompt')) and _str_list(ex.get('answers')) and \
                any(a.strip() == ex['prompt'].strip() for a in ex['answers']):
            err('the "wrong" sentence is listed as a right answer')
    elif t == 'order':
        if not _str_list(ex.get('words')) or len(ex['words']) < 3:
            err('needs 3+ "words", in the right order')
        if 'alternatives' in ex and not _str_list(ex['alternatives']):
            err('"alternatives" must be a list of sentences')
    elif t == 'error':
        parts = ex.get('parts')
        if not _str_list(parts) or len(parts) < 3:
            err('needs 3+ "parts"')
        elif not _int(ex.get('wrong')) or not 0 <= ex['wrong'] < len(parts):
            err('"wrong" must be the index of the wrong part')
        if not _str(ex.get('fix')):
            err('missing "fix"')

    if errors:
        return errors
    try:
        if t == 'mc' and not evaluate(ex, ex['answer'])['correct']:
            err('the marked answer is not accepted')
        elif t == 'error' and not evaluate(ex, ex['wrong'])['correct']:
            err('the marked part is not accepted')
        elif t == 'order' and not evaluate(ex, ex['words'])['correct']:
            err('the word order is not accepted')
        elif t in TYPED:
            for a in ex['answers']:
                if not evaluate(ex, a)['correct']:
                    err(f'answer not accepted by the checker: "{a}"')
            for trap in ex.get('traps') or []:
                if evaluate(ex, trap['answer'])['correct']:
                    err(f'wrong answer is accepted as right: "{trap["answer"]}"')
            if t == 'correct' and evaluate(ex, ex['prompt'])['correct']:
                err('the unchanged wrong sentence is accepted')
    except (KeyError, TypeError, IndexError, AttributeError) as exc:
        err(f'checker failed ({exc})')
    return errors
