"""Rate limits for endpoints that spend Gemini quota.

AI practice works without an account (demo users), so these routes cannot require
login. Without a limit, anyone could drain the shared Gemini quota with a loop.
Anonymous callers are limited per IP, logged-in learners per account.
"""
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class AIAnonThrottle(AnonRateThrottle):
    scope = 'ai_anon'


class AIUserThrottle(UserRateThrottle):
    scope = 'ai_user'


AI_THROTTLES = [AIAnonThrottle, AIUserThrottle]
