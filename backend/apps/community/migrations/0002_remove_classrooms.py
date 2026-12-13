# Classes (teacher mode) were removed: the app is for independent learners.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('community', '0001_initial'),
    ]

    operations = [
        migrations.RemoveField(model_name='classroom', name='students'),
        migrations.DeleteModel(name='Assignment'),
        migrations.DeleteModel(name='ClassroomMember'),
        migrations.DeleteModel(name='Classroom'),
    ]
