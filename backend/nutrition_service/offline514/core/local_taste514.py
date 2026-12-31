"""Online pairwise logistic learner with feature-local discount on conflicting evidence."""
from collections import defaultdict
from math import exp

class LocalTaste:
    def __init__(self):
        self.weights=defaultdict(float)
        self.recent=defaultdict(float)

    def update(self,win,lose):
        delta=dict(win)
        for key,value in lose.items():
            delta[key]=delta.get(key,0.)-value
        margin=sum(self.weights.get(k,0.)*v for k,v in delta.items())
        step=.5/(1+exp(max(-40,min(40,margin))))
        for k in self.weights:
            self.weights[k]*=.99
        for k,v in delta.items():
            if not v:continue
            # Evidence is updated only when this feature distinguishes the meals.
            self.recent[k]=.5*self.recent[k]+v
            if self.weights[k]*self.recent[k]<0 and self.recent[k]*v>0:
                self.weights[k]*=.5
            self.weights[k]+=step*v

    def score(self,features):
        return sum(self.weights.get(k,0.)*v for k,v in features.items())

    @classmethod
    def replay(cls,learner,account,slot):
        state=cls()
        for a,b in learner.history.get((account,slot),()):
            state.update(learner.features[a],learner.features[b])
        return state

class RevisionTaste:
    """Correct stale comparisons only when the same two options reverse."""
    def __init__(self):
        self.weights=defaultdict(float)
        self.previous={}
        self.reasons={}
        self.step=0

    def record_reason(self, win, lose, food, direction):
        """Latest explicit reason per food and meal time. Retire reversed comparisons."""
        pair = tuple(sorted((win, lose)))
        for code, (_, _, source, winner) in list(self.reasons.items()):
            if pair == source and winner != win:
                del self.reasons[code]
        if food is not None:
            self.reasons[food] = (direction, self.step, pair, win)

    def reason_score(self, food):
        if food not in self.reasons:
            return 0.
        direction, at, _, _ = self.reasons[food]
        return .25 * direction * .90 ** (self.step - at)

    def score(self,features):
        return sum(self.weights.get(k,0.)*v for k,v in features.items())

    def update(self,learner,a,b,food=None):
        self.step+=1
        win,lose=learner.features[a],learner.features[b]
        foods = () if food is None else (food,) if isinstance(food, int) else food
        if self.reasons:
            self.record_reason(a,b,None,0)
        for code in foods:
            self.record_reason(a,b,code,1 if ('food',code) in win else -1)
        delta=dict(win)
        for k,v in lose.items():
            delta[k]=delta.get(k,0.)-v
        key=tuple(sorted((a,b)))
        old,at,total=self.previous.get(key,(a,self.step,0.))
        total*=.99**(self.step-at)
        for k in self.weights:self.weights[k]*=.99
        if old!=a:
            for k,v in delta.items():self.weights[k]+=total*v
            total=0.
        margin=sum(self.weights.get(k,0.)*v for k,v in delta.items())
        step=.5/(1+exp(max(-40,min(40,margin))))
        for k,v in delta.items():self.weights[k]+=step*v
        self.previous[key]=(a,self.step,total+step)

    @classmethod
    def replay(cls,learner,account,slot):
        state=cls()
        key = (account,slot)
        reasons = getattr(learner,'reason_history',{}).get(key)
        for index,(a,b) in enumerate(learner.history.get(key,())):
            state.update(learner,a,b,reasons[index] if reasons else None)
        return state
