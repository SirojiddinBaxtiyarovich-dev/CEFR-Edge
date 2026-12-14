"""Rate limits for answer checking. It works without an account (demo learners), so it is
limited per IP for anonymous callers and per account for signed-in learners. The final
assessment has its own, tighter limit: each attempt returns a score, and unlimited fast
attempts would let a script work out the answers one question at a time."""
from rest_framework.throttling import AnonRateThrottle, UserRateThrottle


class CheckAnonThrottle(AnonRateThrottle):
    scope = 'grammar_check_anon'


class CheckUserThrottle(UserRateThrottle):
    scope = 'grammar_check_user'


class AssessmentAnonThrottle(AnonRateThrottle):
    scope = 'grammar_assessment_anon'


class AssessmentUserThrottle(UserRateThrottle):
    scope = 'grammar_assessment_user'


CHECK_THROTTLES = [CheckAnonThrottle, CheckUserThrottle]
ASSESSMENT_THROTTLES = [AssessmentAnonThrottle, AssessmentUserThrottle]
