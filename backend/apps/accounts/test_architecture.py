"""Guards the layering between backend apps so import cycles cannot creep back in.

Layers (an app may only import from layers below it):

    levels, community        aggregate data from the practice apps
    speaking, evaluations,
    vocabulary               practice features, built on ai_engine
    ai_engine, accounts      foundations: import no other app
"""
import ast
from pathlib import Path

from django.test import SimpleTestCase

APPS_DIR = Path(__file__).resolve().parent.parent
APPS = sorted(p.name for p in APPS_DIR.iterdir() if (p / '__init__.py').exists())
FOUNDATIONS = {'accounts', 'ai_engine'}


def imports_of(app: str) -> set:
    """Other apps imported by production code of `app` (tests and migrations excluded)."""
    found = set()
    for path in (APPS_DIR / app).rglob('*.py'):
        if path.name.startswith('test') or 'migrations' in path.parts:
            continue
        for node in ast.walk(ast.parse(path.read_text())):
            names = [node.module] if isinstance(node, ast.ImportFrom) and node.level == 0 and node.module else []
            if isinstance(node, ast.Import):
                names = [a.name for a in node.names]
            found |= {n.split('.')[0] for n in names if n.split('.')[0] in APPS and n.split('.')[0] != app}
    return found


class ArchitectureTests(SimpleTestCase):
    def test_there_are_apps_to_check(self):
        self.assertIn('accounts', APPS)
        self.assertIn('levels', APPS)

    def test_foundation_apps_import_no_other_app(self):
        for app in FOUNDATIONS:
            self.assertEqual(imports_of(app), set(), f'{app} must not import other apps')

    def test_there_are_no_import_cycles_between_apps(self):
        graph = {app: imports_of(app) for app in APPS}

        def visit(node, path):
            self.assertNotIn(node, path, f'import cycle: {" -> ".join([*path, node])}')
            for dep in graph[node]:
                visit(dep, [*path, node])

        for app in APPS:
            visit(app, [])
