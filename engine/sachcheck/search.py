"""Candidate fact-checks: Tavily web search (restricted to fact-check sites) + local store."""
import json
import re
import httpx
from . import config


def tavily_search(query: str, max_results: int = 6) -> list[dict]:
    if not config.TAVILY_API_KEY or not query.strip():
        return []
    r = httpx.post(
        "https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {config.TAVILY_API_KEY}"},
        json={
            "query": ("fact check " + query)[:390],
            "search_depth": "basic",
            "max_results": max_results,
            "include_domains": config.FACTCHECK_DOMAINS,
        },
        timeout=20,
    )
    r.raise_for_status()
    out = []
    for item in r.json().get("results", []):
        out.append({
            "id": item["url"],
            "claim": item.get("title", ""),
            "summary": clean_snippet(item.get("content") or "")[:500],  # short snippet only, never whole articles
            "sources": [{"name": _site_name(item["url"]), "url": item["url"],
                         "published_at": item.get("published_date")}],
            "origin": "tavily",
        })
    return out


def local_candidates() -> list[dict]:
    if not config.LOCAL_STORE.exists():
        return []
    rows = []
    with open(config.LOCAL_STORE, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                row = json.loads(line)
                row.setdefault("origin", "local")
                rows.append(row)
    return rows


def _site_name(url: str) -> str:
    host = re.sub(r"^https?://(www\.)?", "", url).split("/")[0]
    names = {"boomlive.in": "BOOM", "altnews.in": "Alt News", "factly.in": "Factly",
             "vishvasnews.com": "Vishvas News", "newschecker.in": "Newschecker",
             "thequint.com": "The Quint WebQoof", "indiatoday.in": "India Today Fact Check",
             "factcheck.afp.com": "AFP Fact Check", "newsmeter.in": "NewsMeter",
             "youturn.in": "YouTurn", "factcrescendo.com": "Fact Crescendo", "aajtak.in": "Aaj Tak Fact Check",
             "digiteye.in": "Digiteye", "newsmobile.in": "NewsMobile", "pib.gov.in": "PIB Fact Check"}
    for k, v in names.items():
        if host.endswith(k):
            return v
    return host


# Verdict is READ from the fact-checker's own published wording, never generated.
_VERDICT_RULES = [
    ("SATIRE", r"\bsatire\b|\bsatirical\b|व्यंग्य"),
    ("MISLEADING", r"\bmisleading\b|\bmissing context\b|\bout of context\b|\bpartly false\b|भ्रामक|গুমৰাহ|தவறாக வழிநடத்தும்"),
    ("FALSE", r"\bfalse\b|\bfake\b|\bdebunk|\bhoax\b|\bmorphed\b|\bdoctored\b|\bedited\b|\bno,\s|\bnot true\b|\bbaseless\b|फर्जी|फ़र्ज़ी|झूठा|झूठी|गलत|ग़लत|ভুয়া|মিথ্যা|பொய்|తప్పు|ఫేక్|ಸುಳ್ಳು|खोटा|ખોટો|വ്യാജ"),
    ("TRUE", r"\bis true\b|\bclaim is correct\b|\bgenuine\b|सच है|सही है"),
]


# A fact-check HEADLINE that negates the claim ("X does not Y", "ख़त्म नहीं करता") is a debunk.
# Applied to the headline only, never to the body text.
_HEADLINE_DEBUNK = (r"\bdoes not\b|\bdoesn't\b|\bdid not\b|\bdidn't\b|\bis not\b|\bisn't\b|\bwas not\b|"
                    r"\bno evidence\b|\brumou?r\b|\bfalsely\b|\bwrongly\b|नहीं|अफवाह|अफ़वाह|নয়|இல்லை|కాదు|ಅಲ್ಲ|नाही")


def read_verdict(cand: dict) -> tuple[str, str | None]:
    if cand.get("verdict"):
        return cand["verdict"], cand.get("verdict_raw")
    headline = cand.get("claim", "")
    # Headline first (most reliable), then headline + snippet
    for text in (headline, f"{headline} {cand.get('summary', '')}"):
        for label, pat in _VERDICT_RULES:
            m = re.search(pat, text, re.IGNORECASE)
            if m:
                return label, m.group(0)
        if text is headline:
            m = re.search(_HEADLINE_DEBUNK, headline, re.IGNORECASE)
            if m:
                return "FALSE", m.group(0)
    return "UNVERIFIED", None


_JUNK = re.compile(r"copyright|©|all rights reserved|click here|subscribe|get in touch|contact us|"
                   r"sign up|newsletter|follow us|read more|\[\.\.\.\]|\.\.\.$", re.IGNORECASE)


def clean_snippet(text: str) -> str:
    """Drop site boilerplate lines and broken fragments from a search snippet."""
    lines = [l.strip() for l in re.split(r"\n+", text or "")]
    keep = [l for l in lines if l and not _JUNK.search(l) and len(l) > 25]
    out = " ".join(keep)
    out = re.sub(r"\s*\[\.\.\.\]\s*", " ", out)
    out = re.sub(r"#+\s*", "", out)
    return " ".join(out.split())


def site_search(query: str, domain: str, max_results: int = 5) -> list[dict]:
    """Find the fact-check article for a matched claim on its own site (used for enrichment)."""
    if not config.TAVILY_API_KEY or not query.strip():
        return []
    r = httpx.post(
        "https://api.tavily.com/search",
        headers={"Authorization": f"Bearer {config.TAVILY_API_KEY}"},
        json={"query": query[:390], "search_depth": "basic", "max_results": max_results,
              "include_domains": [domain]},
        timeout=15,
    )
    r.raise_for_status()
    return [{"title": i.get("title", ""), "url": i["url"], "content": clean_snippet(i.get("content") or "")[:600],
             "published_date": i.get("published_date")} for i in r.json().get("results", [])]
