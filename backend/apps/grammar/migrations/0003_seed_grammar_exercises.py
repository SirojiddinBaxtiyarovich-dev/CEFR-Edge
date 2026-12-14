from django.db import migrations


def seed(apps, schema_editor):
    from grammar.content import load_exercises

    load_exercises(apps.get_model('grammar', 'GrammarExercise'))


class Migration(migrations.Migration):
    dependencies = [
        ('grammar', '0002_grammar_exercise'),
    ]

    operations = [
        migrations.RunPython(seed, migrations.RunPython.noop),
    ]
