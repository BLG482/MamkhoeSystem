"""Unified offline nutrition entry point. Run inside the project's Python environment.

Use one Processor514 per worker, with a durable feedback database outside its
temporary model directory. The caller authenticates the account and supplies
consent on both plan and answer. Pass recent_days from the previous result
in the next request for consecutive days.
"""
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import RLock
import sys

from .run import Planner, BUNDLE_HASH
from .taste514 import Taste, catalog_key

MODEL_SHA = '7d4bbc077950561bee480be98a07c1c30aa7be8b8ccba22621a331ea1761bdd6'
VERSION = 'offline514-r10'


class Processor514:
    def __init__(self, root, database, source):
        if source not in ('live', 'simulation'):
            raise ValueError('Choose live or simulation')
        self.source = source
        self.database = Path(database).resolve() if database is not None else None
        self._lock = RLock()
        self._planner = Planner(root, energy=True)
        model = self._planner.s.model
        if (len(model.items) != 514 or model.model_sha != MODEL_SHA
                or len(model.schema) != 56 or not callable(model.predict)):
            raise RuntimeError('Unexpected nutrition model or meal catalog')
        # Admin meals append immutable IDs. Keep existing feedback in the base namespace.
        self._base_catalog_key = catalog_key(self._planner.s.adapter.store)

    def _taste(self, account, consent):
        if consent is not True:
            raise PermissionError('Feedback requires explicit consent')
        if self.database is None:
            raise ValueError('Feedback requires a persistent database path')
        return Taste(self._planner, self.database, account, consent=consent, source=self.source,
                     base_catalog_key=self._base_catalog_key)

    def plan(self, request, days=1, *, unavailable=(), account=None, consent=False,
             use_learned=True, record_feedback=True, rated_meals=None):
        if type(consent) is not bool or type(days) is not int or not 1 <= days <= 3:
            raise ValueError('Expected boolean consent and 1 to 3 days')
        with self._lock:
            personal = self._taste(account, consent) if consent else None
            if personal is not None:
                personal.use_learned = use_learned
                personal.record_feedback = record_feedback
                personal.rated_meals = rated_meals or {}
            result = self._planner.plan(request, days, variety=True, spread_likes=True,
                                        unavailable=unavailable, personal=personal)
            result['processor'] = dict(version=VERSION, catalog_size=len(self._planner.s.model.items),
                                       weights='expanded56.txt', model_sha256=MODEL_SHA,
                                       bundle_sha256=BUNDLE_HASH, feedback_enabled=consent)
            return result

    def answer(self, token, choice, *, account, consent, reason_food_id=None, reason_food_ids=None):
        with self._lock:
            return self._taste(account, consent).answer(token, choice, reason_food_id=reason_food_id,
                                                       reason_food_ids=reason_food_ids)


@contextmanager
def open_processor(*, database=None, source):
    with TemporaryDirectory() as folder:
        root = Path(folder)
        try:
            yield Processor514(root, database, source)
        finally:
            # Engine adds extracted module locations to the process search path.
            extracted = {str(root / 'new' / sub) for sub in ('','v6')}
            sys.path[:] = [entry for entry in sys.path if entry not in extracted]
