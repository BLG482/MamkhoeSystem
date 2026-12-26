"""Pairwise logistic predictors replayed from existing per-slot choices."""
from math import exp, sqrt
from collections import defaultdict


def encode(learner, mid):
    # Category overlap transfers even when two meals share no exact food.
    groups = learner.groups[mid]
    out = {k: .5*v for k, v in learner.features[mid].items() if k[0] != "group"}
    for g in sorted(groups):
        out["group", g] = 1.6 / max(1, len(groups)**.75)
    return out


class TwoSpeed:
    """A slow estimate plus a faster estimate, local to one account/meal slot."""
    def __init__(self):
        self.long = defaultdict(float)
        self.fast = defaultdict(float)
        self.surprise = 0.

    def update(self, win, lose):
        delta = dict(win)
        for k, v in lose.items():
            delta[k] = delta.get(k, 0.) - v
        delta = {k: v for k, v in delta.items() if v}
        if not delta:
            return
        norm = max(1., sqrt(sum(v*v for v in delta.values())))
        for weights, decay, rate in ((self.long, .99, 1.), (self.fast, .70, 1.6)):
            margin = sum(weights.get(k, 0.)*v for k, v in delta.items())
            if weights is self.long:
                # Decay unexpected outcomes, ignoring completely unseen comparisons.
                if abs(margin) > .02:
                    self.surprise = .65*self.surprise + .35*float(margin < 0)
            step = rate/(norm*(1 + exp(max(-40, min(40, margin)))))
            for k in weights:
                weights[k] *= decay
            for k, value in delta.items():
                weights[k] += step*value

    def scores(self, features):
        slow = sum(v*self.long.get(k, 0.) for k,v in features.items())
        fast = sum(v*self.fast.get(k, 0.) for k,v in features.items())
        ratio = max(.10, min(.95, (self.surprise-.2)*1.7))
        return dict(slow=slow, fast=fast, adaptive=slow*(1-ratio)+fast*ratio)


def replay(learner, account, slot):
    state = TwoSpeed()
    for win, lose in learner.history.get((account,slot),[]):
        state.update(encode(learner,win), encode(learner,lose))
    return state
