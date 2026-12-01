"""Pull live prices from a Bloomberg Terminal into the switching pages.

Needs a logged-in Bloomberg Terminal on this machine and `pip install blpapi`
(from Bloomberg's own index: see README).

    python tools/bloomberg_prices.py              # curve dashboards + model
    python tools/bloomberg_prices.py --months 24  # shorter curve
    python tools/bloomberg_prices.py --no-open    # don't open a browser
    python tools/bloomberg_prices.py --history-from 2022-01-01

Writes out/baseload.html, out/peak.html and out/index.html. out/ is
git-ignored: Bloomberg data is licensed to you and must not be published, so
nothing this script fetches is ever written inside the tracked sources.

Tickers follow the CDS/CSS spreadsheet this model was built from:
  EUA        EEUAM{n} Index
  API2       XA{n+1} Comdty          (month n reads one contract ahead)
  TTF        TTFGBOM / TTFG{n}MON / TTFG{n}M BCFV Index
  baseload   FEGBM{n} Index          (German baseload)
  peak       FEGPM{n} Index          (German peakload)
  EUR/USD    EURUSD Curncy
History is the month-ahead series of the same (EEUAM1, XA2, TTFG1MON,
FEGBM1, FEGPM1, EURUSD), daily, on the days every series has a price.
"""
from __future__ import annotations

import argparse
import base64
import json
import re
import sys
import urllib.parse
import webbrowser
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "out"
FIELD = "PX_LAST"


def ttf_ticker(n: int) -> str:
    if n == 0:
        return "TTFGBOM BCFV Index"
    return f"TTFG{n}MON BCFV Index" if n < 10 else f"TTFG{n}M BCFV Index"


def tickers_for(n: int) -> dict[str, str]:
    return {
        "eua": f"EEUAM{n} Index",
        "api2Usd": f"XA{n + 1} Comdty",
        "ttf": ttf_ticker(n),
        "base": f"FEGBM{n} Index",
        "peak": f"FEGPM{n} Index",
    }


def fetch(securities: list[str]) -> dict[str, float]:
    """One ReferenceDataRequest for PX_LAST on every security."""
    import blpapi  # imported here so --help works without Bloomberg

    opts = blpapi.SessionOptions()
    opts.setServerHost("localhost")
    opts.setServerPort(8194)
    session = blpapi.Session(opts)
    if not session.start():
        sys.exit("Could not start a Bloomberg session. Is the Terminal running and logged in?")
    try:
        if not session.openService("//blp/refdata"):
            sys.exit("Could not open //blp/refdata.")
        svc = session.getService("//blp/refdata")
        req = svc.createRequest("ReferenceDataRequest")
        for s in securities:
            req.getElement("securities").appendValue(s)
        req.getElement("fields").appendValue(FIELD)
        session.sendRequest(req)

        out: dict[str, float] = {}
        while True:
            ev = session.nextEvent(5000)
            for msg in ev:
                if not msg.hasElement("securityData"):
                    continue
                arr = msg.getElement("securityData")
                for i in range(arr.numValues()):
                    sd = arr.getValueAsElement(i)
                    sec = sd.getElementAsString("security")
                    fd = sd.getElement("fieldData")
                    if fd.hasElement(FIELD):
                        out[sec] = fd.getElementAsFloat(FIELD)
            if ev.eventType() == blpapi.Event.RESPONSE:
                return out
            if ev.eventType() == blpapi.Event.TIMEOUT:
                sys.exit("Bloomberg did not answer within 5 seconds.")
    finally:
        session.stop()


HISTORY = {  # month-ahead (M+1) contracts, the same series as curve month 1
    "api2Usd": "XA2 Comdty",
    "ttf": "TTFG1MON BCFV Index",
    "eua": "EEUAM1 Index",
    "base": "FEGBM1 Index",
    "peak": "FEGPM1 Index",
    "eurusd": "EURUSD Curncy",
}


def fetch_history(start: date) -> dict:
    """Daily PX_LAST for the month-ahead series, kept only on days all have."""
    import blpapi

    opts = blpapi.SessionOptions()
    opts.setServerHost("localhost")
    opts.setServerPort(8194)
    session = blpapi.Session(opts)
    if not session.start() or not session.openService("//blp/refdata"):
        sys.exit("Could not start a Bloomberg session for the history request.")
    series: dict[str, dict[str, float]] = {}
    try:
        svc = session.getService("//blp/refdata")
        for key, sec in HISTORY.items():
            req = svc.createRequest("HistoricalDataRequest")
            req.getElement("securities").appendValue(sec)
            req.getElement("fields").appendValue(FIELD)
            req.set("startDate", start.strftime("%Y%m%d"))
            req.set("endDate", date.today().strftime("%Y%m%d"))
            req.set("periodicitySelection", "DAILY")
            session.sendRequest(req)
            got: dict[str, float] = {}
            while True:
                ev = session.nextEvent(15000)
                for msg in ev:
                    if not msg.hasElement("securityData"):
                        continue
                    fd = msg.getElement("securityData").getElement("fieldData")
                    for i in range(fd.numValues()):
                        row = fd.getValueAsElement(i)
                        if row.hasElement(FIELD):
                            got[str(row.getElementAsDatetime("date"))[:10]] = row.getElementAsFloat(FIELD)
                if ev.eventType() == blpapi.Event.RESPONSE:
                    break
                if ev.eventType() == blpapi.Event.TIMEOUT:
                    sys.exit(f"Bloomberg timed out on the history for {sec}.")
            series[key] = got
    finally:
        session.stop()

    cols = ["d", "api2Usd", "ttf", "eua", "base", "peak", "eurusd"]
    days = sorted(set.intersection(*(set(v) for v in series.values())))
    rows = [[d] + [round(series[c][d], 4) for c in cols[1:]] for d in days]
    return {"label": "Month ahead", "cols": cols, "rows": rows}


def month_label(first: date, n: int) -> str:
    y, m = divmod(first.month - 1 + n, 12)
    return date(first.year + y, m + 1, 1).strftime("%b-%y")


def build_curve(months: int) -> dict:
    per_month = [tickers_for(n) for n in range(months)]
    secs = sorted({t for row in per_month for t in row.values()} | {"EURUSD Curncy"})
    px = fetch(secs)
    missing = [s for s in secs if s not in px]

    today = date.today()
    prompt = date(today.year + (today.month == 12), today.month % 12 + 1, 1)
    rows = []
    for n, tk in enumerate(per_month):
        if any(tk[k] not in px for k in tk):
            continue  # a month with any gap is left out, not filled
        rows.append({"label": month_label(prompt, n), **{k: round(px[t], 4) for k, t in tk.items()}})
    if not rows:
        sys.exit("No complete months came back. Missing: " + ", ".join(missing[:10]))
    if missing:
        print(f"warning: {len(missing)} securities had no {FIELD}, e.g. {', '.join(missing[:5])}")
    return {"source": "Bloomberg", "asof": today.isoformat(),
            "eurusd": round(px.get("EURUSD Curncy", 1.15), 5), "months": rows}


def js_hash(state: dict) -> str:
    """The same encoding as ui.js: btoa(encodeURIComponent(JSON))."""
    raw = json.dumps(state, separators=(",", ":"))
    quoted = urllib.parse.quote(raw, safe="-_.!~*'()")
    return "#s=" + base64.b64encode(quoted.encode("ascii")).decode("ascii")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--months", type=int, default=36, help="curve length, 1-37 (default 36)")
    ap.add_argument("--no-open", action="store_true", help="write the files but do not open a browser")
    ap.add_argument("--history-from", default="2020-01-01",
                    help="start of the month-ahead history, YYYY-MM-DD (default 2020-01-01)")
    a = ap.parse_args()
    if not 1 <= a.months <= 37:
        sys.exit("--months must be between 1 and 37")

    for f in ("index.html", "baseload.html", "peak.html"):
        if not (ROOT / f).exists():
            sys.exit(f"{f} is missing - run `node build.js` first.")

    curve = build_curve(a.months)
    curve["history"] = fetch_history(date.fromisoformat(a.history_from))
    OUT.mkdir(exist_ok=True)
    blob = json.dumps(curve, separators=(",", ":"))
    marker = re.compile(r"/\*CURVE-START\*/.*?/\*CURVE-END\*/", re.S)
    for f in ("baseload.html", "peak.html"):
        html = (ROOT / f).read_text(encoding="utf-8")
        html, n = marker.subn(lambda _: f"/*CURVE-START*/{blob}/*CURVE-END*/", html, count=1)
        if n != 1:
            sys.exit(f"{f} has no curve marker - rebuild with `node build.js`.")
        (OUT / f).write_text(html, encoding="utf-8")
    (OUT / "index.html").write_text((ROOT / "index.html").read_text(encoding="utf-8"), encoding="utf-8")

    p = curve["months"][0]
    prompt_state = {"api2Usd": p["api2Usd"], "eurusd": curve["eurusd"], "ttf": p["ttf"],
                    "eua": p["eua"], "power": p["base"]}
    print(f"prompt {p['label']}: API2 {p['api2Usd']:.2f} $/t, TTF {p['ttf']:.2f}, "
          f"EUA {p['eua']:.2f}, base {p['base']:.2f}, peak {p['peak']:.2f}, EURUSD {curve['eurusd']:.4f}")
    h = curve["history"]["rows"]
    print(f"wrote {len(curve['months'])} curve months and {len(h)} days of month-ahead history "
          f"({h[0][0] if h else '-'} to {h[-1][0] if h else '-'}) to {OUT}")
    if not a.no_open:
        webbrowser.open((OUT / "index.html").as_uri() + js_hash(prompt_state))
        webbrowser.open((OUT / "baseload.html").as_uri())
        webbrowser.open((OUT / "peak.html").as_uri())


if __name__ == "__main__":
    main()
