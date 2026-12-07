"""Word of the day for the Telegram bot (word, Uzbek meaning, example)."""
from datetime import date

WORDS = [
    ('achieve', 'erishmoq', 'She worked hard to achieve her goal.'),
    ('confident', "o'ziga ishongan", 'Practice makes you more confident when you speak.'),
    ('improve', 'yaxshilamoq', 'I read every day to improve my vocabulary.'),
    ('opportunity', 'imkoniyat', 'Studying abroad is a great opportunity.'),
    ('challenge', 'qiyinchilik, sinov', 'Learning a new language is a fun challenge.'),
    ('curious', 'qiziquvchan', 'Children are naturally curious about the world.'),
    ('reliable', 'ishonchli', 'He is a reliable friend who always helps me.'),
    ('generous', 'saxiy', 'My grandmother is the most generous person I know.'),
    ('crowded', 'gavjum', 'The bazaar is always crowded on Sundays.'),
    ('delicious', 'mazali', 'Uzbek plov is delicious.'),
    ('environment', 'atrof-muhit', 'We should protect the environment.'),
    ('experience', 'tajriba', 'Working in a team gave me useful experience.'),
    ('fluent', 'ravon', 'I want to become fluent in English.'),
    ('habit', 'odat', 'Reading before bed is a good habit.'),
    ('independent', 'mustaqil', 'Living alone made me more independent.'),
    ('knowledge', 'bilim', 'Knowledge is power.'),
    ('memorable', 'esda qolarli', 'Our trip to Samarkand was memorable.'),
    ('necessary', 'zarur', 'Is it necessary to book a ticket in advance?'),
    ('patient', 'sabrli', 'A good teacher is always patient.'),
    ('persuade', 'ishontirmoq, ko\'ndirmoq', 'I persuaded my friend to join the course.'),
    ('recommend', 'tavsiya qilmoq', 'I recommend this book to everyone.'),
    ('responsible', "mas'uliyatli", 'She is responsible for the whole project.'),
    ('skill', "ko'nikma", 'Time management is an important skill.'),
    ('successful', 'muvaffaqiyatli', 'He runs a successful small business.'),
    ('tradition', "an'ana", 'Navruz is an old tradition in Uzbekistan.'),
    ('valuable', 'qimmatli', 'Your advice was very valuable to me.'),
    ('volunteer', "ko'ngilli", 'I volunteer at a library on weekends.'),
    ('worried', 'xavotirli', 'I was worried before the exam.'),
    ('afford', "qurbi yetmoq", 'I can\'t afford a new phone right now.'),
    ('anxious', 'hayajonli, bezovta', 'She felt anxious before her interview.'),
    ('appreciate', 'qadrlamoq', 'I really appreciate your help.'),
    ('benefit', 'foyda', 'Regular exercise has many benefits.'),
    ('deadline', "so'nggi muddat", 'The deadline for the essay is Friday.'),
    ('efficient', 'samarali', 'Public transport is cheap and efficient.'),
    ('encourage', "rag'batlantirmoq", 'My parents always encourage me to study.'),
    ('essential', 'muhim, zarur', 'Water is essential for life.'),
    ('familiar', 'tanish', 'This song sounds familiar.'),
    ('gradually', 'asta-sekin', 'My English is gradually getting better.'),
    ('impressive', 'ta\'sirli', 'The view from the mountain was impressive.'),
    ('meanwhile', 'shu orada', 'I cooked dinner; meanwhile, my brother cleaned the room.'),
]


def word_of_the_day(day: date):
    return WORDS[day.toordinal() % len(WORDS)]
