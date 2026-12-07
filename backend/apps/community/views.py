"""Gamification, leaderboard, classrooms (teacher mode) and Telegram linking."""
import os
from collections import defaultdict
from datetime import date, datetime, time, timedelta

from django.db.models import Avg, Max
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from evaluations.models import WritingEvaluation
from speaking.models import MockExam, SpeakingSession
from . import progress
from .models import Assignment, Classroom, ClassroomMember, TelegramChat, TelegramLinkCode

MAX_CLASSES_PER_TEACHER = 10
MAX_STUDENTS_PER_CLASS = 200


def _bad(msg, code=status.HTTP_400_BAD_REQUEST):
    return Response({'error': msg}, status=code)


# --- Gamification -------------------------------------------------------------

@api_view(['GET'])
def my_progress(request):
    """XP, level, streak and badges for the logged-in learner."""
    return Response(progress.user_progress(request.user))


@api_view(['GET'])
def global_leaderboard(request):
    """This week's top learners on the whole platform."""
    return Response(progress.leaderboard(me=request.user))


# --- Classrooms -----------------------------------------------------------------

def _assignment_json(a: Assignment, student=None):
    data = {
        'id': a.pk,
        'title': a.title,
        'kind': a.kind,
        'instructions': a.instructions,
        'dueDate': a.due_date.isoformat() if a.due_date else None,
        'createdAt': a.created_at.isoformat(),
    }
    if student is not None:
        data['done'] = _assignment_done(a, student)
    return data


def _assignment_done(a: Assignment, student) -> bool:
    model = {'speaking': SpeakingSession, 'writing': WritingEvaluation, 'exam': MockExam}[a.kind]
    return model.objects.filter(user=student, created_at__gte=a.created_at).exists()


def _class_summary(c: Classroom, role: str):
    return {
        'id': c.pk,
        'name': c.name,
        'code': c.code if role == 'teacher' else None,
        'role': role,
        'teacher': progress.display_name(c.teacher),
        'students': c.memberships.count(),
        'createdAt': c.created_at.isoformat(),
    }


@api_view(['GET', 'POST'])
def classes(request):
    """List my classes (teaching and joined) or create a new one."""
    user = request.user
    if request.method == 'POST':
        name = (request.data.get('name') or '').strip() if isinstance(request.data.get('name'), str) else ''
        if not 2 <= len(name) <= 80:
            return _bad('Class name must be 2-80 characters')
        if user.classrooms_taught.count() >= MAX_CLASSES_PER_TEACHER:
            return _bad(f'You can have at most {MAX_CLASSES_PER_TEACHER} classes')
        c = Classroom.objects.create(name=name, teacher=user)
        return Response(_class_summary(c, 'teacher'), status=status.HTTP_201_CREATED)

    return Response({
        'teaching': [_class_summary(c, 'teacher') for c in user.classrooms_taught.select_related('teacher')],
        'joined': [_class_summary(c, 'student') for c in user.classrooms_joined.select_related('teacher')],
    })


@api_view(['POST'])
def join_class(request):
    code = request.data.get('code')
    code = code.strip().upper() if isinstance(code, str) else ''
    c = Classroom.objects.filter(code=code).select_related('teacher').first()
    if not c:
        return _bad('No class found with this code', status.HTTP_404_NOT_FOUND)
    if c.teacher_id == request.user.pk:
        return _bad('You are the teacher of this class')
    if c.memberships.count() >= MAX_STUDENTS_PER_CLASS:
        return _bad('This class is full')
    ClassroomMember.objects.get_or_create(classroom=c, student=request.user)
    return Response(_class_summary(c, 'student'))


def _student_row(student, week_xp):
    speaking = SpeakingSession.objects.filter(user=student)
    last_exam = MockExam.objects.filter(user=student).first()
    last_dates = [
        d for d in (
            speaking.aggregate(m=Max('created_at'))['m'],
            WritingEvaluation.objects.filter(user=student).aggregate(m=Max('created_at'))['m'],
            last_exam.created_at if last_exam else None,
        ) if d
    ]
    avg = speaking.aggregate(a=Avg('score'))['a']
    p = progress.user_progress(student)
    return {
        'username': student.username,
        'name': progress.display_name(student),
        'cefrLevel': student.cefr_level,
        'weekXp': week_xp.get(student.pk, 0),
        'xp': p['xp'],
        'streak': p['streak'],
        'speakingSessions': p['counts']['speaking'],
        'writingSubmissions': p['counts']['writing'],
        'mockExams': p['counts']['exam'],
        'avgSpeakingScore': round(avg) if avg is not None else None,
        'lastBand': float(last_exam.band) if last_exam else None,
        'lastActive': max(last_dates).isoformat() if last_dates else None,
        'week': p['calendar'],
    }


@api_view(['GET', 'DELETE'])
def class_detail(request, pk):
    """Teacher: every student's progress. Student: class leaderboard and homework."""
    c = get_object_or_404(Classroom.objects.select_related('teacher'), pk=pk)
    user = request.user
    is_teacher = c.teacher_id == user.pk
    is_member = c.memberships.filter(student=user).exists()
    if not (is_teacher or is_member):
        return _bad('Not found', status.HTTP_404_NOT_FOUND)

    if request.method == 'DELETE':
        if is_teacher:
            c.delete()
        else:
            c.memberships.filter(student=user).delete()  # leave the class
        return Response(status=status.HTTP_204_NO_CONTENT)

    student_ids = list(c.memberships.values_list('student_id', flat=True))
    board = progress.leaderboard(student_ids, me=None if is_teacher else user, limit=50)
    data = {
        **_class_summary(c, 'teacher' if is_teacher else 'student'),
        'leaderboard': board,
        'assignments': [
            _assignment_json(a, None if is_teacher else user) for a in c.assignments.all()[:30]
        ],
    }
    if is_teacher:
        week_xp = progress.weekly_xp(student_ids)
        members = c.memberships.select_related('student').order_by('student__first_name', 'student__username')
        rows = [_student_row(m.student, week_xp) for m in members]
        data['studentsDetail'] = rows
        for a in data['assignments']:
            obj = c.assignments.get(pk=a['id'])
            a['doneCount'] = sum(_assignment_done(obj, m.student) for m in members)
    return Response(data)


@api_view(['POST'])
def remove_student(request, pk):
    c = get_object_or_404(Classroom, pk=pk, teacher=request.user)
    username = request.data.get('username')
    deleted, _ = c.memberships.filter(student__username=username).delete()
    if not deleted:
        return _bad('Student not found', status.HTTP_404_NOT_FOUND)
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['POST'])
def create_assignment(request, pk):
    c = get_object_or_404(Classroom, pk=pk, teacher=request.user)
    d = request.data
    title = d.get('title').strip() if isinstance(d.get('title'), str) else ''
    kind = d.get('kind')
    if not 2 <= len(title) <= 120:
        return _bad('Title must be 2-120 characters')
    if kind not in dict(Assignment.KIND_CHOICES):
        return _bad('kind must be speaking, writing or exam')
    instructions = d.get('instructions') if isinstance(d.get('instructions'), str) else ''
    due = None
    if d.get('dueDate'):
        try:
            due = date.fromisoformat(str(d['dueDate']))
        except ValueError:
            return _bad('dueDate must be YYYY-MM-DD')
    a = Assignment.objects.create(classroom=c, title=title, kind=kind, instructions=instructions[:1000], due_date=due)
    return Response(_assignment_json(a), status=status.HTTP_201_CREATED)


@api_view(['DELETE'])
def delete_assignment(request, pk, assignment_id):
    a = get_object_or_404(Assignment, pk=assignment_id, classroom_id=pk, classroom__teacher=request.user)
    a.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


# --- Telegram -------------------------------------------------------------------

def bot_username():
    return os.environ.get('TELEGRAM_BOT_USERNAME', '').lstrip('@')


@api_view(['GET', 'POST', 'DELETE'])
def telegram_link(request):
    """GET: link status. POST: a fresh deep link to connect the bot. DELETE: disconnect."""
    user = request.user
    chat = TelegramChat.objects.filter(user=user).first()
    if request.method == 'DELETE':
        if chat:
            chat.user = None
            chat.save(update_fields=['user'])
        return Response(status=status.HTTP_204_NO_CONTENT)

    data = {
        'botConfigured': bool(os.environ.get('TELEGRAM_BOT_TOKEN') and bot_username()),
        'botUsername': bot_username() or None,
        'linked': bool(chat),
        'telegramName': (chat.first_name or chat.tg_username) if chat else None,
        'reminders': chat.reminders if chat else None,
    }
    if request.method == 'POST':
        if not data['botConfigured']:
            return _bad('The Telegram bot is not configured yet', status.HTTP_503_SERVICE_UNAVAILABLE)
        code = TelegramLinkCode.issue(user)
        data['link'] = f'https://t.me/{bot_username()}?start={code.code}'
    return Response(data)


@api_view(['PATCH'])
def telegram_settings(request):
    chat = TelegramChat.objects.filter(user=request.user).first()
    if not chat:
        return _bad('Telegram is not connected', status.HTTP_404_NOT_FOUND)
    if isinstance(request.data.get('reminders'), bool):
        chat.reminders = request.data['reminders']
        chat.save(update_fields=['reminders'])
    return Response({'reminders': chat.reminders})



# --- Progress history (Learning Progress page) -----------------------------------

@api_view(['GET'])
def my_history(request):
    """Real charts for the progress page: 12-week heatmap, weekly score trends, exam bands."""
    user = request.user
    today = timezone.localdate()
    since_day = today - timedelta(days=83)
    since = timezone.make_aware(datetime.combine(since_day, time.min))

    per_day = defaultdict(int)
    weeks = defaultdict(lambda: {'speaking': [], 'writing': [], 'sessions': 0})
    this_monday = today - timedelta(days=today.weekday())

    def add(created, kind, score):
        d = timezone.localtime(created).date()
        per_day[d] += 1
        monday = d - timedelta(days=d.weekday())
        weeks[monday]['sessions'] += 1
        if score is not None and kind in ('speaking', 'writing'):
            weeks[monday][kind].append(score)

    speaking = SpeakingSession.objects.filter(user=user, created_at__gte=since)
    writing = WritingEvaluation.objects.filter(user=user, created_at__gte=since)
    exams = MockExam.objects.filter(user=user, created_at__gte=since)
    for created, score in speaking.values_list('created_at', 'score'):
        add(created, 'speaking', score)
    for created, score in writing.values_list('created_at', 'overall_score'):
        add(created, 'writing', score)
    for created in exams.values_list('created_at', flat=True):
        add(created, 'exam', None)

    def avg(xs):
        return round(sum(xs) / len(xs)) if xs else None

    week_rows = []
    for i in range(7, -1, -1):
        monday = this_monday - timedelta(weeks=i)
        w = weeks.get(monday, {'speaking': [], 'writing': [], 'sessions': 0})
        week_rows.append({
            'weekStart': monday.isoformat(),
            'speakingAvg': avg(w['speaking']),
            'writingAvg': avg(w['writing']),
            'sessions': w['sessions'],
        })

    all_exams = MockExam.objects.filter(user=user).order_by('-created_at')[:12]
    recent = (
        [{'type': 'speaking', 'title': 'Telegram voice answer' if s.topic == 'Telegram voice' else f'Conversation — {s.topic}',
          'detail': f'{s.word_count} words', 'score': f'{s.score}', 'date': s.created_at.isoformat()}
         for s in SpeakingSession.objects.filter(user=user)[:8]]
        + [{'type': 'writing', 'title': 'Essay check', 'detail': f'CEFR {w.cefr_level}',
            'score': f'{w.overall_score}', 'date': w.created_at.isoformat()}
           for w in WritingEvaluation.objects.filter(user=user)[:8]]
        + [{'type': 'exam', 'title': 'Speaking mock exam', 'detail': f'CEFR {e.cefr_level}',
            'score': f'Band {e.band}', 'date': e.created_at.isoformat()}
           for e in all_exams[:8]]
    )
    recent.sort(key=lambda r: r['date'], reverse=True)

    return Response({
        'heatmap': [
            {'date': (since_day + timedelta(days=i)).isoformat(), 'count': per_day.get(since_day + timedelta(days=i), 0)}
            for i in range(84)
        ],
        'weeks': week_rows,
        'exams': [
            {'date': e.created_at.isoformat(), 'band': float(e.band), 'cefrLevel': e.cefr_level,
             'fluency': float(e.fluency), 'lexical': float(e.lexical), 'grammar': float(e.grammar),
             'pronunciation': float(e.pronunciation)}
            for e in reversed(list(all_exams))
        ],
        'recent': recent[:10],
        'telegramAnswers': SpeakingSession.objects.filter(user=user, topic='Telegram voice').count(),
    })
