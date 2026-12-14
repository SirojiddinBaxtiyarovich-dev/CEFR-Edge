# Grammar Academy content

A lesson has two halves, kept in two places:

| What | Where | Who sees it |
| --- | --- | --- |
| Theory: meta, intro, explanation, rules, formulas, forms, examples, mistakes | `src/grammar/content/<level>/<lesson-id>.json` | Bundled into the site |
| Exercises: practice and the final assessment, **with their answers** | Database table `GrammarExercise`, seeded from `backend/apps/grammar/content/<level>/<lesson-id>.json` | Server only |

The browser gets the exercises without answers, traps or explanations
(`GET /api/v1/grammar/lessons/<id>/exercises/`). The server marks every answer:

- `POST …/check/` `{exerciseId, response, first}` marks one **practice** answer and returns the
  verdict (right answer, reason, rule). Assessment questions cannot be checked this way.
- `POST …/assessment/` `{answers: {questionId: response}}` marks the whole final test. The
  answers are returned only once the test is passed. After a failed attempt the learner sees
  the score per question type.

Both work without an account (demo learners); only signed-in learners' results are saved.
The marking code is `backend/apps/grammar/checker.py`.

## Editing exercises

Use the admin: **Grammar exercises**. Saving runs the same checker learners are marked by:
every listed answer must be accepted and every trap rejected, otherwise the save is refused.
Untick *is active* to take an exercise out without deleting it.

The seed files are loaded by migration `0003` on a fresh database, and by
`python manage.py load_grammar`, which only **adds** missing exercises, so admin edits survive
deploys. `load_grammar --overwrite` resets existing exercises to the files;
`load_grammar --check` only validates them (the test suite runs the same check).

## Exercise shapes

Every exercise has `id` (unique in its lesson), `type` and `explainUz` (the rule, in Uzbek,
shown after checking).

| type | fields |
| --- | --- |
| `mc` | `prompt`, `options: [{text, why?}]` (every wrong option needs `why`), `answer` (index) |
| `gap` | `prompt` with exactly one `___`, `answers`, `hint?`, `traps?` |
| `correct` | `prompt` (a sentence with one mistake), `answers`, `traps?` |
| `build` | `prompt`, `cue` (`"she / like / coffee"`), `answers`, `traps?` |
| `order` | `words` in the right order (the server shuffles them), `alternatives?` |
| `translate` | `uz`, `answers`, `hint?`, `traps?` |
| `error` | `parts` (the sentence in clickable pieces), `wrong` (index), `fix` |

`traps` are typical wrong answers with the reason they are wrong: `[{"answer", "why"}]`.

Typed answers are compared after normalisation: case, extra spaces, curly quotes, final
punctuation and contractions (`don't` = `do not`; `he's` = `he is` or `he has`) never make
a right answer wrong.
