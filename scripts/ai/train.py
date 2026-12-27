#!/usr/bin/env python3
"""
Trains the small neural network with which Sherlock reads a question (src/ai/).

  python3 -m venv venv && venv/bin/pip install jax numpy
  venv/bin/python scripts/ai/train.py            # about two minutes on a laptop

It learns from questions put together from phrases.py and is measured on questions
written by hand (questions.tsv), which it never sees in training. Output:
  public/data/ask-model.bin   the weights, one byte each
  src/ai/model.meta.json      shapes, scales, labels and the measured scores
  src/ai/__fixtures__/ask.json  results for the tests of the TypeScript version

What it answers about a question: the topic (one of 19 variables, "everything" or
"not something we have"), the direction asked about, whether it asks for a forecast
or a cause, the language, and which words name the place.
"""
import json, random, re, sys, time, unicodedata
from pathlib import Path
import numpy as np
import jax, jax.numpy as jnp
from phrases import EN, RU, KY, NONE, AREAS

ROOT = Path(__file__).resolve().parents[2]
SEED = 7
BUCKETS, DIM, HIDDEN, TAG_HIDDEN = 8192, 32, 64, 32
MAX_WORDS, MAX_GRAMS = 20, 32
N_TRAIN, EPOCHS, BATCH = 90000, 6, 256
TOPICS = list(EN.keys())[:-1] + ["ALL", "NONE"]
DIRS, KINDS, LANGS = ["open", "up", "down"], ["trend", "forecast", "cause"], ["en", "ru", "ky"]
rnd = random.Random(SEED)

# ---------------------------------------------------------------- text → numbers (the same in src/ai/text.ts)
SAME = str.maketrans("өүң", "оун")

def words_of(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s) if not 0x300 <= ord(c) <= 0x36F).lower().translate(SAME)
    return re.findall(r"[^\W_]+", s)[:MAX_WORDS]

def h(s):
    x = 0x811C9DC5
    for c in s:
        x = ((x ^ ord(c)) * 0x01000193) & 0xFFFFFFFF
    return x % BUCKETS

def grams(w):
    """The word itself and its pieces of 3 to 5 letters. Digits lose their value: 1990 → 0000."""
    w = "<" + re.sub(r"\d", "0", w) + ">"
    out = [h(w)]
    for n in (3, 4, 5):
        out += [h(w[i:i + n]) for i in range(len(w) - n + 1)]
    return out[:MAX_GRAMS]

def pair(a, b):
    f = lambda w: re.sub(r"\d", "0", w)
    return h(f(a) + " " + f(b))

# ---------------------------------------------------------------- making questions
cities = json.loads((ROOT / "public/data/cities.json").read_text())["towns"]
NAMES = {"en": [], "ru": []}
for name, *_, other, _state in cities:
    if h(name) % 10 == 0:
        continue  # every tenth town is kept out, so that the tagger is tested on names it never saw
    NAMES["en"].append(name)
    ru = [o for o in other.split("|") if re.search("[а-яё]", o, re.I)]
    if ru:
        NAMES["ru"].append(ru[-1])
NAMES["ky"] = NAMES["ru"]
VOW = "аеёиоуыэюяөү"

def ru_case(n):
    """Endings of the prepositional, genitive, dative and instrumental case: enough to recognise a name."""
    last = n[-1].lower()
    if last in "ая":
        return n[:-1] + rnd.choice(["е", "и", "ы", "у", "ой", "е", "е"])
    if last == "ь":
        return n[:-1] + rnd.choice(["и", "е", "я", "ю", "и"])
    if last == "й":
        return n[:-1] + rnd.choice(["е", "я", "ем"])
    if last in "оеиыуэюё":
        return n
    return n + rnd.choice(["е", "е", "е", "а", "у", "ом"])

def ky_case(n):
    v = [c for c in n.lower() if c in VOW]
    v = v[-1] if v else "а"
    a = "е" if v in "еэиё" else "о" if v == "о" else "ө" if v in "өү" else "а"
    i = "и" if v in "еэиё" else "у" if v in "оуюё" else "ү" if v in "өү" else "ы"
    hard = n[-1].lower() in "пткхфцчшщс"
    d = "т" if hard else "д"
    return n + rnd.choice([d + a, d + a, d + a, d + a + "гы", "н" + i + "н" if not hard else "т" + i + "н", d + a + "н"])

def place(lang):
    """(text to insert, the name's own words). The words before a name are not part of it."""
    n = rnd.choice(AREAS[lang].split("|")) if rnd.random() < (0.5 if lang == "ky" else 0.22) else rnd.choice(NAMES[lang])
    r = rnd.random()
    if lang == "en":
        n = n[4:] if n.startswith("the ") else n
        return rnd.choice(["in ", "in ", "in ", "in the city of ", "at ", "near ", "over ", "around ", "for ", ""]) + n if r < 0.9 else n + "'s region", n
    if lang == "ru":
        if r < 0.72:
            c = ru_case(n)
            return rnd.choice(["в ", "в ", "в ", "в ", "во ", "на ", "над ", "около ", "под "]) + c, c
        return rnd.choice(["", "в городе ", "город ", "г. ", "в "]) + n, n
    c = ky_case(n) if r < 0.85 else n
    return c + rnd.choice(["", "", "", " шаарында", " шаары"]) if r >= 0.85 else c, c

YEAR = lambda: str(rnd.randint(1981, 2025))
def period(lang):
    a, b, n = YEAR(), YEAR(), rnd.choice(["10", "15", "20", "25", "30", "40"])
    return rnd.choice({
        "en": [f"since {a}", f"from {a} to {b}", f"between {a} and {b}", f"over the last {n} years", f"in the last {n} years", "since the 1980s", "in recent years", "these days", "now", "compared with the past", "than before", "than it used to be", "nowadays", f"than {n} years ago", f"after {a}", f"{a}-{b}", "over the decades", "lately", "every year"],
        "ru": [f"с {a} года", f"с {a} по {b}", f"с {a} по {b} год", f"за последние {n} лет", f"за {n} лет", "в последние годы", "сейчас", "по сравнению с прошлым", "чем раньше", "чем прежде", f"чем {n} лет назад", f"после {a} года", f"{a}-{b}", "за последние десятилетия", "теперь", f"чем в {a}", "с каждым годом", "в наше время", "со временем", "летом", "зимой", "весной"],
        "ky": [f"{a}-жылдан бери", f"{a}-жылдан {b}-жылга чейин", f"акыркы {n} жылда", f"{n} жылда", "акыркы жылдары", "азыр", "мурдагыга караганда", "мурункуга караганда", f"{n} жыл мурункуга караганда", f"{a}-{b}", "жылдан жылга", "убакыт өткөн сайын", "жайында", "кышында"],
    }[lang])

def clause(lang, topic, p):
    """The question without place and period, and what it asks: direction and kind."""
    P = {"en": EN, "ru": RU, "ky": KY}[lang][topic]
    c = rnd.choice
    kind = rnd.choices(["trend", "forecast", "cause"], [0.74, 0.13, 0.13])[0]
    if topic == "ALL":
        w, n = c(P["whole"]), c(P["nom"])
        if kind == "trend":
            return {"en": c([w, w, w, f"is {n} changing", f"has {n} changed", f"{n}", f"how is {n} changing", f"{n} trend"]),
                    "ru": c([w, w, w, f"меняется ли {n}", f"изменился ли {n}", f"{n}", f"как меняется {n}", f"{n} меняется"]),
                    "ky": c([w, w, w, f"{n} өзгөрүп жатабы", f"{n} өзгөрдүбү", f"{n}", f"{n} кандай өзгөрүп жатат"])}[lang], "open", kind
        if kind == "forecast":
            return {"en": c([f"what will {n} be like", f"what will {n} be tomorrow", f"weather forecast", f"how will {n} change", f"what will change", "the forecast for tomorrow", f"what will happen to {n}", "weather for next week"]),
                    "ru": c([f"какая погода будет завтра", f"какая будет погода", f"какой будет {n}", "прогноз погоды", f"как изменится {n}", "что изменится", f"что будет с климатом", f"какой климат будет", "погода на завтра", "погода на неделю"]),
                    "ky": c(["эртең аба ырайы кандай болот", "аба ырайынын божомолу", f"{n} кандай болот", f"{n} кандай өзгөрөт", "эртеңки аба ырайы", "климат эмне болот", "эмне өзгөрөт"])}[lang], "open", kind
        return {"en": c([f"why is {n} changing", f"why has {n} changed", f"what causes climate change", f"why does {n} change", f"what makes {n} change"]),
                "ru": c([f"почему меняется {n}", f"почему изменился {n}", "из-за чего меняется климат", f"от чего меняется {n}", "в чём причина изменения климата", "кто виноват в изменении климата"]),
                "ky": c([f"эмне үчүн {n} өзгөрүп жатат", f"эмнеден {n} өзгөрдү", "климат эмне себептен өзгөрөт", f"{n} неге өзгөрдү"])}[lang], "open", kind

    d = rnd.choices(["open", "up", "down"], [0.26, 0.37, 0.37])[0]
    nom = c(P["nom"])
    much = c(P["much"])
    if d == "open":
        if kind == "trend":
            return {"en": c([f"is {nom} changing", f"has {nom} changed", f"{nom}", f"{nom}", f"did {nom} change", f"how did {nom} change", f"how has {nom} changed", f"{nom}", f"{nom} trend", f"show me {nom}", f"what about {nom}", f"is {nom} rising or falling", f"is there more or less {much}", f"any change in {nom}", f"tell me about {nom}", f"do we get as much {much}", f"how much {much} is there"]),
                    "ru": c([f"меняется ли {nom}", f"{nom}", f"{nom}", f"изменилась ли {nom}", f"{nom} {c(['изменился', 'изменилось', 'изменились'])}", f"как изменилась {nom}", f"как меняется {nom}", f"как менялась {nom}", f"{nom}", f"{nom} меняется", f"покажи {nom}", f"что с {much}", f"{nom} растёт или падает", f"стало больше или меньше {much}", f"{much} стало больше или меньше", f"тренд {nom}", f"что происходит с {nom}", f"сколько {much}", f"расскажи про {nom}", f"какая {nom}"]),
                    "ky": c([f"{nom} өзгөрүп жатабы", f"{nom} өзгөрдүбү", f"{nom} кандай өзгөрдү", f"{nom}", f"{nom}", f"{nom} кандай", f"{nom} көбөйдүбү же азайдыбы", f"{nom} жөнүндө айтып бер", f"{nom} көрсөт", f"{nom} кандай өзгөрүп жатат", f"канча {much} бар"])}[lang], d, kind
        if kind == "forecast":
            return {"en": c([f"what will {nom} be", f"how will {nom} change", f"what will happen to {nom}", f"forecast of {nom}", f"will there be {much} tomorrow", f"will it be {c(P['up'])} tomorrow", f"will {much} come tomorrow", f"{nom} tomorrow", f"will we have {much} next week"]),
                    "ru": c([f"какая будет {nom}", f"как изменится {nom}", f"что будет с {much}", f"прогноз {nom}", f"{nom} завтра", f"будет ли завтра {nom}", f"какая {nom} будет завтра", f"сколько будет {much}", f"что станет с {much}"]),
                    "ky": c([f"{nom} кандай болот", f"{nom} кандай өзгөрөт", f"эртең {nom} болобу", f"{nom} эмне болот", f"эртең {nom} кандай болот", f"келечекте {nom} кандай болот"])}[lang], d, kind
        return {"en": c([f"why is {nom} changing", f"what affects {nom}", f"what causes {much}", f"why does {nom} change", f"why did {nom} change", f"where does {much} come from"]),
                "ru": c([f"почему меняется {nom}", f"от чего зависит {nom}", f"из-за чего меняется {nom}", f"почему изменилась {nom}", f"что влияет на {nom}", f"почему бывает {nom}"]),
                "ky": c([f"эмне үчүн {nom} өзгөрөт", f"{nom} эмнеден көз каранды", f"{nom} неге өзгөрдү", f"{nom} эмнеден өзгөрүп жатат"])}[lang], d, kind

    up = d == "up"
    adj, st = c(P[d]), c(P["Up" if up else "Down"])
    if lang == "en":
        v3, ving, ved, more = (c(["rises", "increases", "goes up", "grows"]), c(["rising", "increasing", "going up", "growing", "getting higher", "climbing"]), c(["risen", "increased", "gone up", "grown"]), c(["more", "more", "a lot more"])) if up else (c(["falls", "decreases", "goes down", "drops"]), c(["falling", "decreasing", "going down", "dropping", "getting lower", "declining", "shrinking"]), c(["fallen", "decreased", "gone down", "dropped", "declined"]), c(["less", "less", "fewer", "much less"]))
        if kind == "trend":
            return c([f"is it getting {adj}", f"is it {adj}", f"has it become {adj}", f"did it get {adj}", f"{adj}", f"it is {adj}", f"is {nom} {ving}", f"has {nom} {ved}", f"{nom} is {ving}", f"is there {more} {much}", f"do we get {more} {much}", f"{more} {much}", f"are there {more} {much}", f"is there {more} {much} now", st, st, st, f"is it true that {st}"]), d, kind
        if kind == "forecast":
            return c([f"will it get {adj}", f"will it be {adj}", f"will {nom} {'rise' if up else 'fall'}", f"will there be {more} {much}", f"is it going to be {adj}", f"when will it get {adj}", f"will {much} {'increase' if up else 'disappear'}", f"will it be {adj} in 2050", f"by 2060 will there be {more} {much}", f"will we have {more} {much}"]), d, kind
        return c([f"why is it getting {adj}", f"why is it {adj}", f"why {st}", f"why is there {more} {much}", f"why is {nom} {ving}", f"what makes it {adj}", f"what causes {more} {much}", f"why has {nom} {ved}", f"the reason why {st}", f"why is it so {adj}"]), d, kind
    if lang == "ru":
        v, vp, more = (c(["растёт", "увеличивается", "повышается", "поднимается", "усиливается"]), c([a + b for a, b in [("вырос", "")] + [(a, b) for a in ("вырос", "увеличил", "повысил", "поднял", "усилил", "прибавил") for b in (("ла", "ло", "ли") if a == "вырос" else ("ся", "ась", "ось", "ись"))]]), c(["больше", "больше", "намного больше", "чаще"])) if up else (c(["падает", "снижается", "уменьшается", "понижается", "сокращается"]), c([a + b for a in ("упал", "снизил", "уменьшил", "понизил", "сократил", "ослабел", "убавил") for b in (("", "а", "о", "и") if a in ("упал", "ослабел") else ("ся", "ась", "ось", "ись"))]), c(["меньше", "меньше", "намного меньше", "реже"]))
        added = c([f"{much} прибавилось", f"{much} добавилось"]) if up else c([f"{much} убавилось", f"{much} поубавилось", f"{much} почти не осталось"])
        if kind == "trend":
            return c([f"стало ли {adj}", f"стало {adj}", f"становится {adj}", f"становится ли {adj}", f"{adj}", f"{adj} ли теперь", f"{adj} стало", f"растёт ли {nom}" if up else f"падает ли {nom}", f"{nom} {v}", f"{nom} {vp}", f"стало ли больше {much}" if up else f"стало ли меньше {much}", f"{much} стало {more}", f"{more} стало {much}", f"{more} ли {much}", f"{more} {much}", f"{much} {more}", added, st, st, st, st, f"правда что {st}"]), d, kind
        if kind == "forecast":
            return c([f"будет ли {adj}", f"станет ли {adj}", f"будет {adj}", f"{adj} будет", f"будет ли {more} {much}", f"{much} будет {more}", f"{'вырастет' if up else 'упадёт'} ли {nom}", f"когда станет {adj}", f"скоро ли станет {adj}", f"станет ли {more} {much}", f"к 2050 году станет {adj}", f"в 2050 году будет {adj}", f"скоро {'вырастет' if up else 'исчезнет'} {nom}", f"{'увеличится' if up else 'исчезнет'} ли {nom}", f"скоро ли {'вырастет' if up else c(['исчезнет', 'пропадёт', 'растает', 'закончится'])} {nom}", f"{nom} {'повысится' if up else 'снизится'}"]), d, kind
        return c([f"почему стало {adj}", f"почему становится {adj}", f"почему так {adj}", f"почему {st}", f"почему {much} стало {more}", f"почему стало {more} {much}", f"из-за чего стало {adj}", f"из-за чего {st}", f"почему {nom} {v}", f"почему {nom} {vp}", f"в чём причина что стало {adj}", f"от чего стало {more} {much}", f"зачем {st}", f"отчего {st}"]), d, kind
    # Kyrgyz: a statement becomes a question with -бы/-би/-бу/-бү
    def ask(s):
        m = s.split(" ")
        w = m[-1]
        vs = [x for x in w if x in VOW]
        i = {"а": "ы", "ы": "ы", "я": "ы", "е": "и", "и": "и", "э": "и", "о": "у", "у": "у", "ю": "у", "ө": "ү", "ү": "ү"}.get(vs[-1] if vs else "а", "ы")
        return " ".join(m[:-1] + [re.sub("т$", "", w) + ("" if not w.endswith("т") else "") + ("п" if w[-1] in "пткс" and not w.endswith("т") else "б") + i])
    v = c(["көбөйдү", "жогорулады", "өстү", "чоңойду", "күчөдү", "көтөрүлдү", "көбөйүп жатат", "өсүп жатат", "жогорулап баратат"]) if up else c(["азайды", "төмөндөдү", "кемиди", "түштү", "азайып калды", "азайып жатат", "төмөндөп баратат", "басаңдады"])
    more = c(["көп", "көбүрөөк", "көп болуп калды"]) if up else c(["аз", "азыраак", "аз болуп калды"])
    if kind == "trend":
        s = c([f"{nom} {v}", f"{much} {v}", f"{much} {more}", f"{adj} болуп калды", f"{adj} болуп баратат", st, st, st])
        return c([ask(s), ask(s), s, f"{s} деген туурабы", f"{adj}"]), d, kind
    if kind == "forecast":
        return c([f"{adj} болобу", f"{much} {'көбөйөбү' if up else 'азаябы'}", f"{nom} {'жогорулайбы' if up else 'төмөндөйбү'}", f"качан {adj} болот", f"2050-жылы {adj} болобу", f"келечекте {adj} болобу", f"{much} {'көп' if up else 'аз'} болобу", f"эртең {adj} болобу", f"{much} {'көбөйөт' if up else 'жок болот'}", f"2050-жылы {adj}бы"]), d, kind
    return c([f"эмне үчүн {st}", f"эмне үчүн {adj} болуп баратат", f"неге {st}", f"эмнеден {st}", f"эмне себептен {nom} {v}", f"эмне үчүн {nom} {v}", f"{nom} неге {v}", f"эмнеге {adj}", f"эмне үчүн {much} {v}"]), d, kind

BEFORE = {"en": ["", "", "", "", "please tell me ", "I wonder ", "is it true that ", "my grandma says ", "hey, ", "can you check if ", "do you know ", "really, ", "it feels like ", "people say that "],
          "ru": ["", "", "", "", "скажи пожалуйста, ", "мне интересно, ", "правда ли что ", "правда что ", "бабушка говорит что ", "мой дедушка говорит что ", "привет, ", "проверь, ", "а ", "говорят что ", "мне кажется ", "кажется, ", "реально ", "вот скажи, "],
          "ky": ["", "", "", "", "айтчы, ", "айтып берчи, ", "чоң апам айтат, ", "чынбы, ", "кызык, ", "салам, ", "менимче ", "текшерчи, "]}
AFTER = {"en": ["", "", "", "", " or not", ", right?", ", is that true", " do you think", ", am I right", " or is it just me"],
         "ru": ["", "", "", "", " или нет", ", это правда", ", да", ", так ли это", " или мне кажется", ", он прав", ", верно", " на самом деле"],
         "ky": ["", "", "", "", ", чынбы", ", туурабы", " же жокпу", ", ушундайбы"]}
LATIN = dict(zip("абвгдеёжзийклмнопрстуфхцчшщъыьэюя", "a b v g d e e zh z i y k l m n o p r s t u f h ts ch sh sch  y  e yu ya".split(" ")))
latin = lambda s: "".join(LATIN.get(c, c) for c in s.lower())

def typo(w):
    if len(w) < 4 or w.isdigit():
        return w
    i = rnd.randrange(1, len(w) - 1)
    return rnd.choice([w[:i] + w[i + 1:], w[:i] + w[i + 1] + w[i] + w[i + 2:], w[:i] + w[i] + w[i:], w[:i] + rnd.choice("аеиоу" if re.search("[а-я]", w, re.I) else "aeiou") + w[i + 1:]])

def question():
    lang = rnd.choices(LANGS, [0.3, 0.4, 0.3])[0]
    topic = rnd.choices(TOPICS, [4.0 if t == "T2M" else 1.3 if t in ("PRECTOTCORR", "SNODP", "ALL", "WS2M") else 3.0 if t == "NONE" else 1.0 for t in TOPICS])[0]
    if topic == "NONE":
        text, d, k = rnd.choice(NONE[lang].split("|")), "open", "trend"
        if rnd.random() < 0.15:
            k = rnd.choice(["forecast", "cause"])
            text = {"en": {"forecast": "will there be ", "cause": "why "}, "ru": {"forecast": "будет ли ", "cause": "почему "}, "ky": {"forecast": "келечекте ", "cause": "эмне үчүн "}}[lang][k] + text
    else:
        text, d, k = clause(lang, topic, rnd)
    name = ""
    if rnd.random() < (0.35 if topic == "NONE" else 0.62):
        ins, name = place(lang)
        r = rnd.random()
        ws = text.split(" ")
        cut = 0 if r < 0.35 else len(ws) if r < 0.85 else rnd.randint(0, len(ws))
        text = " ".join(ws[:cut] + [ins] + ws[cut:])
    if rnd.random() < 0.4:
        text = f"{text} {period(lang)}" if rnd.random() < 0.6 else f"{period(lang)} {text}"
    text = rnd.choice(BEFORE[lang]) + text + rnd.choice(AFTER[lang])
    if lang != "en" and rnd.random() < 0.08:
        text, name = latin(text), latin(name)
    ws, own = words_of(text), words_of(name)
    tag = [0] * len(ws)
    for i in range(len(ws) - len(own) + 1 if own else 0):
        if ws[i:i + len(own)] == own:
            tag[i:i + len(own)] = [1] * len(own)
            break
    if rnd.random() < 0.3 and ws:
        i = rnd.randrange(len(ws))
        ws[i] = typo(ws[i])
    return ws, tag, TOPICS.index(topic), DIRS.index(d), KINDS.index(k), LANGS.index(lang)

def encode(qs):
    n = len(qs)
    G = np.full((n, MAX_WORDS, MAX_GRAMS), -1, np.int32)
    B = np.full((n, MAX_WORDS), -1, np.int32)
    for q, ws in enumerate(qs):
        for i, w in enumerate(ws):
            g = grams(w)
            G[q, i, :len(g)] = g
            if i:
                B[q, i] = pair(ws[i - 1], w)
    return G, B

# ---------------------------------------------------------------- the network
def init(key):
    k = jax.random.split(key, 8)
    g = lambda k, a, b: jax.random.normal(k, (a, b)) * (2 / (a + b)) ** 0.5
    return {"E": jax.random.normal(k[0], (BUCKETS, DIM)) * 0.1,
            "H": g(k[1], DIM * 3, HIDDEN), "Hb": jnp.zeros(HIDDEN),
            "O": g(k[2], HIDDEN, len(TOPICS) + 9), "Ob": jnp.zeros(len(TOPICS) + 9),
            "P": g(k[3], DIM * 5, TAG_HIDDEN), "Pb": jnp.zeros(TAG_HIDDEN),
            "Q": g(k[4], TAG_HIDDEN, 1), "Qb": jnp.zeros(1)}

def words_as_numbers(p, G, key=None):
    """One vector per word: the mean of its pieces."""
    gm = (G >= 0).astype(jnp.float32)
    if key is not None:  # forget some pieces, so that no single one decides
        gm = gm * jax.random.bernoulli(key, 0.85, gm.shape)
    W = (p["E"][jnp.maximum(G, 0)] * gm[..., None]).sum(2) / jnp.maximum(gm.sum(2, keepdims=True), 1)
    return W, (G[:, :, 0] >= 0).astype(jnp.float32)

def tagger(p, G, key=None):
    """Which words name a place: each word with its two neighbours on either side."""
    W, on = words_as_numbers(p, G, key)
    V = jnp.pad(W * on[..., None], ((0, 0), (2, 2), (0, 0)))
    ctx = jnp.concatenate([V[:, i:i + MAX_WORDS] for i in range(5)], 2)
    return (jax.nn.relu(ctx @ p["P"] + p["Pb"]) @ p["Q"] + p["Qb"])[..., 0], on

def reader(p, G, B, key=None):
    """Topic, direction, kind and language of a question from which the place has been cut out."""
    a, b, c = jax.random.split(key, 3) if key is not None else (None,) * 3
    W, on = words_as_numbers(p, G, a)
    keep = on if key is None else on * jax.random.bernoulli(b, 0.9, on.shape)
    mean = (W * keep[..., None]).sum(1) / jnp.maximum(keep.sum(1, keepdims=True), 1)
    top = jnp.where(keep[..., None] > 0, W, -1e9).max(1)
    top = jnp.where(keep.sum(1, keepdims=True) > 0, top, 0)
    bm = (B >= 0).astype(jnp.float32)
    if key is not None:
        bm = bm * jax.random.bernoulli(c, 0.8, bm.shape)
    pairs = (p["E"][jnp.maximum(B, 0)] * bm[..., None]).sum(1) / jnp.maximum(bm.sum(1, keepdims=True), 1)
    return jax.nn.relu(jnp.concatenate([mean, top, pairs], 1) @ p["H"] + p["Hb"]) @ p["O"] + p["Ob"]

nT = len(TOPICS)
def ce(logits, y):
    return -(jax.nn.log_softmax(logits)[jnp.arange(y.shape[0]), y]).mean()

def loss(p, key, G, tag, Gt, Bt, y):
    k1, k2 = jax.random.split(key)
    tl, on = tagger(p, G, k1)
    out = reader(p, Gt, Bt, k2)
    l = ce(out[:, :nT], y[:, 0]) + 0.7 * ce(out[:, nT:nT + 3], y[:, 1]) + 0.5 * ce(out[:, nT + 3:nT + 6], y[:, 2]) + 0.7 * ce(out[:, nT + 6:], y[:, 3])
    bce = jnp.maximum(tl, 0) - tl * tag + jnp.log1p(jnp.exp(-jnp.abs(tl)))
    return l + (bce * on).sum() / on.sum() * 2 + 2e-6 * (p["E"] ** 2).sum()

@jax.jit
def step(p, m, v, t, lr, key, *b):
    g = jax.grad(loss)(p, key, *b)
    m = jax.tree.map(lambda a, x: 0.9 * a + 0.1 * x, m, g)
    v = jax.tree.map(lambda a, x: 0.999 * a + 0.001 * x * x, v, g)
    p = jax.tree.map(lambda w, a, b: w - lr * (a / (1 - 0.9 ** t)) / (jnp.sqrt(b / (1 - 0.999 ** t)) + 1e-8), p, m, v)
    return p, m, v

# ---------------------------------------------------------------- measuring
def softmax(x):
    e = np.exp(x - x.max(-1, keepdims=True))
    return e / e.sum(-1, keepdims=True)

def read_questions():
    rows = [l.rstrip("\n").split("\t") for l in (Path(__file__).parent / "questions.tsv").read_text().splitlines() if l and l[0] != "#"]
    return [dict(q=r[0], topic=r[1].split("|"), dir=r[2].split("|"), kind=r[3], lang=r[4], place=r[5], split="dev" if i % 2 == 0 else "test") for i, r in enumerate(rows)]

def without_place(ws, place):
    """Istanbul must not sound like snow, so the topic is read without the name. If nothing else is left, it stays."""
    return [w for w, x in zip(ws, place) if not x] or ws

def predict(p, texts):
    ws = [words_of(t) for t in texts]
    tl = np.asarray(tagger(p, encode(ws)[0])[0])
    out = np.asarray(reader(p, *encode([without_place(w, tl[i] > 0) for i, w in enumerate(ws)])))
    res = []
    for i, w in enumerate(ws):
        T = softmax(out[i, :nT])
        res.append(dict(words=w, topic=T, dir=softmax(out[i, nT:nT + 3]), kind=softmax(out[i, nT + 3:nT + 6]), lang=softmax(out[i, nT + 6:]), place=[float(1 / (1 + np.exp(-x))) for x in tl[i, :len(w)]]))
    return res

def score(rows, preds, show=False):
    ok = {k: 0 for k in ("topic", "top3", "dir", "kind", "lang", "place")}
    for r, a in zip(rows, preds):
        order = np.argsort(-a["topic"])
        got = dict(topic=TOPICS[order[0]] in r["topic"], top3=any(TOPICS[i] in r["topic"] for i in order[:3]), dir=DIRS[a["dir"].argmax()] in r["dir"], kind=KINDS[a["kind"].argmax()] == r["kind"], lang=LANGS[a["lang"].argmax()] == r["lang"],
                   place=[w for w, x in zip(a["words"], a["place"]) if x > 0.5] == (words_of(r["place"]) if r["place"] != "-" else []))
        for k in ok:
            ok[k] += got[k]
        if show and not all(got[k] for k in ("topic", "dir", "kind", "lang", "place")):
            print("  ✗", r["q"], "|", ", ".join(k for k in got if not got[k]), "→", TOPICS[order[0]], f"{a['topic'][order[0]]:.2f}", DIRS[a["dir"].argmax()], KINDS[a["kind"].argmax()], [w for w, x in zip(a["words"], a["place"]) if x > 0.5])
    return {k: round(v / len(rows), 3) for k, v in ok.items()}

def baseline(rows, qs, y):
    """For comparison: take the answer of the training question that shares the most words (no network)."""
    seen = {}
    for ws, t in zip(qs, y[:, 0]):
        for w in set(ws):
            seen.setdefault(w, []).append((t, len(ws)))
    hit = 0
    for r in rows:
        votes = np.zeros(nT)
        for w in set(words_of(r["q"])):
            c = np.bincount([t for t, _ in seen.get(w, [])], minlength=nT)
            if c.sum():
                votes += c / c.sum() * np.log(len(qs) / c.sum())
        hit += TOPICS[int(votes.argmax())] in r["topic"]
    return round(hit / len(rows), 3)

SIMPLE = [("ru", "Стало ли холоднее в {}?", "T2M"), ("ru", "Стало ли жарче в {}?", "T2M"), ("ru", "Стало ли меньше снега в {}?", "SNODP"),
          ("en", "Is it getting colder in {}?", "T2M"), ("en", "Is it hotter in {} than 30 years ago?", "T2M"), ("en", "Is there less rain in {}?", "PRECTOTCORR"),
          ("ky", "{} ысыдыбы?", "T2M"), ("ky", "{} күн суук болуп калдыбы?", "T2M"), ("ky", "{} жаан азайдыбы?", "PRECTOTCORR")]

def towns_check(p):
    """The simplest questions with towns never seen in training: a name must not change the topic."""
    names = [(a, ru[-1]) for a, *_, o, _s in cities if h(a) % 10 == 0 and (ru := [x for x in o.split("|") if re.search("[а-яё]", x, re.I)])]
    names = random.Random(1).sample(names, 300)
    rnd.seed(SEED)
    right = {}
    for lang, q, want in SIMPLE:
        got = predict(p, [q.format(a if lang == "en" else ru_case(b) if lang == "ru" else ky_case(b)) for a, b in names])
        ok = [TOPICS[a["topic"].argmax()] == want for a in got]
        bad = [TOPICS[a["topic"].argmax()] != want and a["topic"].max() >= 0.6 for a in got]
        right[q] = (round(float(np.mean(ok)), 3), round(float(np.mean(bad)), 3))
    return right

if __name__ == "__main__":
    final = "--final" in sys.argv
    t0 = time.time()
    data = [q for q in (question() for _ in range(N_TRAIN)) if q[0]]
    G, _ = encode([q[0] for q in data])
    # sometimes the name stays in: the network must also cope when it was not recognised
    Gt, Bt = encode([without_place(q[0], q[1]) if rnd.random() < 0.8 else q[0] for q in data])
    tag = np.zeros((len(data), MAX_WORDS), np.float32)
    for i, q in enumerate(data):
        tag[i, :len(q[1])] = q[1][:MAX_WORDS]
    y = np.array([q[2:] for q in data])
    print(f"{len(data)} questions in {time.time() - t0:.0f} s, for example:", *[" ".join(q[0]) for q in data[:6]], sep="\n   ")
    key = jax.random.PRNGKey(SEED)
    p = init(key)
    m, v = jax.tree.map(jnp.zeros_like, p), jax.tree.map(jnp.zeros_like, p)
    order, rng, t = np.arange(len(data)), np.random.default_rng(SEED), 0
    total = EPOCHS * (len(data) // BATCH)
    for e in range(EPOCHS):
        rng.shuffle(order)
        for i in range(0, len(order) - BATCH + 1, BATCH):
            b = order[i:i + BATCH]
            t += 1
            lr = 4e-3 * min(1, t / 200) * (1 - t / (total + 1))
            key, k = jax.random.split(key)
            p, m, v = step(p, m, v, t, lr, k, G[b], tag[b], Gt[b], Bt[b], y[b])
    print(f"trained in {time.time() - t0:.0f} s")
    rows = read_questions()
    dev = [r for r in rows if r["split"] == "dev"]
    # one byte per weight
    meta, blob, q8 = {}, b"", {}
    for name, w in p.items():
        w = np.asarray(w)
        s = float(np.abs(w).max() / 127) or 1.0
        q = np.clip(np.round(w / s), -127, 127).astype(np.int8)
        meta[name] = dict(shape=list(w.shape), at=len(blob), scale=s)
        blob += q.tobytes()
        q8[name] = jnp.asarray(q * s, jnp.float32)
    print("dev:", score(dev, predict(q8, [r["q"] for r in dev]), show=True), "| shared words only:", baseline(dev, [q[0] for q in data], y))
    towns = towns_check(q8)
    print("300 unknown towns (right, wrong but sure):", *[f"{q} {a} {b}" for q, (a, b) in towns.items()], sep="\n   ")
    if final:
        test = [r for r in rows if r["split"] == "test"]
        preds = predict(q8, [r["q"] for r in test])
        sc = score(test, preds)
        by = {l: score([r for r in test if r["lang"] == l], [a for r, a in zip(test, preds) if r["lang"] == l])["topic"] for l in LANGS}
        base = baseline(test, [q[0] for q in data], y)
        print("test:", sc, by, "| shared words only:", base)
        (ROOT / "public/data/ask-model.bin").write_bytes(blob)
        out = dict(buckets=BUCKETS, dim=DIM, maxWords=MAX_WORDS, maxGrams=MAX_GRAMS, topics=TOPICS, directions=DIRS, kinds=KINDS, languages=LANGS, tensors=meta, trainedOn=len(data), test=dict(questions=len(test), **sc, topicByLanguage=by, topicBySharedWords=base, unknownTowns=round(float(np.mean([a for a, _ in towns.values()])), 3)))
        (ROOT / "src/ai").mkdir(exist_ok=True)
        (ROOT / "src/ai/model.meta.json").write_text(json.dumps(out, indent=1))
        fx = [dict(q=r["q"], split=r["split"], topic=r["topic"], dir=r["dir"], kind=r["kind"], lang=r["lang"], place=r["place"], out=dict(words=a["words"], topic=[round(float(x), 4) for x in a["topic"]], place=[round(x, 4) for x in a["place"]])) for r, a in zip(rows, predict(q8, [r["q"] for r in rows]))]
        (ROOT / "src/ai/__fixtures__").mkdir(exist_ok=True)
        (ROOT / "src/ai/__fixtures__/ask.json").write_text(json.dumps(fx, ensure_ascii=False, indent=0))
        print(len(blob), "bytes")
