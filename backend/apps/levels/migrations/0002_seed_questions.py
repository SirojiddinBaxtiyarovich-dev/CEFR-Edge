from django.db import migrations


def load_questions(apps, schema_editor):
    from levels.loader import sync_question_bank
    sync_question_bank(apps.get_model("levels", "ExamQuestion"))


class Migration(migrations.Migration):
    dependencies = [('levels', '0001_initial')]
    operations = [migrations.RunPython(load_questions, migrations.RunPython.noop)]
