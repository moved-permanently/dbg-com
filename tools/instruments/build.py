#!/usr/bin/env python3
"""
Builds the instrument search database of the showcase (/api/instruments/search, Cloudflare D1).

Real public reference data:
  - Xetra "All tradable instruments" CSV (shares, ETFs, ETNs, ETCs; cashmarket.deutsche-boerse.com)
  - Eurex products from the free Eurex reference data GraphQL API (futures, options)
Plus invented structured products as test data (knock-outs, warrants, certificates as listed on a
certificates exchange) up to TOTAL rows, so the search runs at a realistic volume. Test rows are
marked in the column `synthetic` (= 1; the column name only means "generated test row", not a
synthetic product), use the user-assigned ISIN prefix QZ (no real ISIN starts with it) and invented
issuer names; the API answers them with "testData": true and the search shows them as "Testdaten"
(German pages) or "test data".

Usage: build.py <xetra.csv> <eurex-products.json> <out-dir> [TOTAL]
Writes <out-dir>/instruments.sqlite (for local timing) and <out-dir>/sql/part-NNN.sql (D1 import).
Deterministic: the same inputs give the same rows.
"""
import csv
import json
import os
import random
import sqlite3
import sys

SCHEMA = """
CREATE TABLE IF NOT EXISTS instruments (
  id INTEGER PRIMARY KEY,
  isin TEXT NOT NULL,
  wkn TEXT,
  symbol TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  issuer TEXT,
  underlying TEXT,
  currency TEXT,
  venue TEXT NOT NULL,
  maturity TEXT,
  maturity_year INTEGER,
  strike REAL,
  segment TEXT,
  synthetic INTEGER NOT NULL DEFAULT 0  -- 1 = generated test row (testData in the API)
);
"""

INDEXES = """
CREATE INDEX IF NOT EXISTS i_isin ON instruments(isin);
CREATE INDEX IF NOT EXISTS i_wkn ON instruments(wkn);
CREATE INDEX IF NOT EXISTS i_type ON instruments(type, issuer);
CREATE INDEX IF NOT EXISTS i_issuer ON instruments(issuer, type);
CREATE INDEX IF NOT EXISTS i_underlying ON instruments(underlying, type, issuer);
CREATE INDEX IF NOT EXISTS i_venue ON instruments(venue, type);
CREATE INDEX IF NOT EXISTS i_currency ON instruments(currency);
CREATE INDEX IF NOT EXISTS i_maturity ON instruments(maturity_year, type);
"""

FTS = """
CREATE VIRTUAL TABLE IF NOT EXISTS instruments_fts USING fts5(
  name, isin, wkn, symbol, content='instruments', content_rowid='id',
  tokenize='unicode61 remove_diacritics 2', prefix='2 3 4'
);
"""

FACET_COLUMNS = ['type', 'issuer', 'underlying', 'currency', 'venue', 'maturity_year']
FACETS = 'DROP TABLE IF EXISTS facet_all;\nCREATE TABLE facet_all (facet TEXT, value TEXT, n INTEGER);\n' + ''.join(
    f"INSERT INTO facet_all SELECT '{c}', {c}, COUNT(*) FROM instruments WHERE {c} IS NOT NULL GROUP BY {c};\n"
    for c in FACET_COLUMNS) + (
    # one row per combination of facet values: the Worker counts filter-only searches here
    'DROP TABLE IF EXISTS facet_cube;\nCREATE TABLE facet_cube AS SELECT type, issuer, underlying, currency, venue, '
    'maturity, maturity_year, COUNT(*) AS n FROM instruments GROUP BY type, issuer, underlying, currency, venue, maturity;\n')

XETRA_TYPES = {'CS': 'Share', 'ETF': 'ETF', 'ETN': 'ETN', 'ETC': 'ETC'}
ETF_ISSUERS = ['iShares', 'Xtrackers', 'Amundi', 'Vanguard', 'SPDR', 'Invesco', 'VanEck', 'WisdomTree',
               'UBS', 'HSBC', 'Franklin', 'JPMorgan', 'Lyxor', 'L&G', 'Global X', 'BNP Paribas', 'Deka',
               'Fidelity', 'Ossiam', 'Xtrackers', 'iShares']

# Invented issuers (Frankfurt districts), so no real bank is shown with products it does not offer.
ISSUERS = ['Mainufer Bank', 'Taunus Capital', 'Roemerberg Securities', 'Westhafen Invest', 'Ostend Finance',
           'Sachsenhausen Markets', 'Nordend Bank', 'Bockenheim Capital', 'Gallus Securities',
           'Bornheim Invest', 'Hoechst Markets', 'Niederrad Bank']
ISSUER_WEIGHTS = [16, 14, 12, 11, 9, 8, 8, 6, 5, 5, 3, 3]

INDICES = [('DAX', 25400, 30), ('MDAX', 29000, 4), ('TecDAX', 3600, 3), ('EURO STOXX 50', 6100, 8),
           ('S&P 500', 6800, 7), ('Nasdaq 100', 24000, 7), ('Dow Jones', 47000, 3), ('Nikkei 225', 49000, 2),
           ('Gold', 4100, 5), ('Silber', 52, 2), ('Brent Crude Oil', 63, 3), ('WTI Crude Oil', 59, 1),
           ('EUR/USD', 1.16, 3), ('Bitcoin', 95000, 3)]
STOCKS = [('SAP', 191.98), ('Allianz', 467.1), ('Commerzbank', 32.15), ('Deutsche Telekom', 27.1),
          ('Siemens Energy', 121.76), ('Siemens', 252.9), ('Bayer', 52.48), ('Münchener Rück', 583.4),
          ('Rheinmetall', 774.1), ('MTU Aero Engines', 336.8), ('Infineon', 44.36), ('Heidelberg Materials', 184.45),
          ('Deutsche Börse', 318.7), ('DHL Group', 58.28), ('BASF', 51.02), ('BMW', 58.64), ('adidas', 170.4),
          ('Deutsche Bank', 30.52), ('Vonovia', 17.58), ('Mercedes-Benz Group', 38.46), ('Fresenius', 52.2),
          ('Hannover Rück', 297.6), ('Merck', 150.5), ('E.ON', 18.97), ('Henkel', 88.36), ('Symrise', 97.44),
          ('Continental', 70.46), ('RWE', 58.04), ('Volkswagen', 68.88), ('Zalando', 29.27), ('Beiersdorf', 81.06),
          ('Daimler Truck', 42.13), ('Siemens Healthineers', 42.96), ('Airbus', 193.52), ('Apple', 270.0),
          ('Microsoft', 480.0), ('NVIDIA', 180.0), ('Tesla', 420.0), ('Amazon', 230.0), ('Alphabet', 300.0),
          ('Meta Platforms', 640.0), ('Netflix', 105.0), ('AMD', 210.0), ('Palantir', 165.0)]
UNDERLYINGS = INDICES + [(n, p, 1) for n, p in STOCKS]
TYPES = [('Knock-out', 45), ('Optionsschein', 25), ('Faktor-Zertifikat', 8), ('Discount-Zertifikat', 8),
         ('Bonus-Zertifikat', 7), ('Aktienanleihe', 4), ('Express-Zertifikat', 2), ('Index-Zertifikat', 1)]
ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'


def isin_check(body):
    """ISIN check digit (Luhn over the letters-as-numbers expansion)."""
    digits = ''.join(str(int(c, 36)) for c in body)
    total = 0
    for i, d in enumerate(reversed(digits)):
        n = int(d) * (2 if i % 2 == 0 else 1)
        total += n // 10 + n % 10
    return str((10 - total % 10) % 10)


def num(value):
    """German number format: 24.000 / 1,16."""
    if value >= 100:
        return f'{value:,.0f}'.replace(',', '.')
    return f'{value:.2f}'.replace('.', ',')


def round_strike(value):
    for limit, step in ((10, 0.05), (100, 1), (1000, 5), (10000, 50), (10 ** 9, 100)):
        if value < limit:
            return round(round(value / step) * step, 2)
    return value


def xetra_rows(path):
    with open(path, encoding='utf-8', errors='replace') as f:
        rows = list(csv.reader(f, delimiter=';'))
    head = rows[2]
    col = {h: i for i, h in enumerate(head)}
    for r in rows[3:]:
        if len(r) < len(head) or r[col['Instrument Status']] != 'Active':
            continue
        kind = XETRA_TYPES.get(r[col['Instrument Type']], r[col['Instrument Type']] or 'Other')
        name = r[col['Instrument']].strip()
        issuer = None
        if kind in ('ETF', 'ETN', 'ETC'):
            first = name.split()[0].lower() if name else ''
            issuer = next((i for i in ETF_ISSUERS if i.lower().startswith(first) or first.startswith(i.lower())), None)
        wkn = r[col['WKN']].strip()
        yield {
            'isin': r[col['ISIN']].strip(), 'wkn': wkn[3:] if wkn.startswith('000') and len(wkn) == 9 else wkn,
            'symbol': r[col['Mnemonic']].strip(), 'name': name, 'type': kind, 'issuer': issuer,
            'underlying': None, 'currency': r[col['Settlement Currency']].strip() or 'EUR', 'venue': 'Xetra',
            'maturity': None, 'maturity_year': None, 'strike': None,
            'segment': r[col['Product Assignment Group Description']].strip(), 'synthetic': 0,
        }


def eurex_rows(path):
    for p in json.load(open(path)):
        line = (p.get('ProductLine') or '').capitalize()  # Future / Option
        yield {
            'isin': p.get('ProductISIN') or '', 'wkn': None, 'symbol': p.get('Product'),
            'name': (p.get('Name') or p.get('Product') or '').replace('FUT ON ', 'Future on ').replace('OPT ON ', 'Option on '),
            'type': line or 'Derivative', 'issuer': 'Eurex', 'underlying': (p.get('UnderlyingName') or '').strip() or None,
            'currency': p.get('Currency'), 'venue': 'Eurex', 'maturity': None, 'maturity_year': None, 'strike': None,
            'segment': (p.get('ProductType') or '').title(), 'synthetic': 0,
        }


def test_rows(count, seed=20261209):
    """The invented certificates and warrants (test data), deterministic for one seed."""
    rnd = random.Random(seed)
    names = [u[0] for u in UNDERLYINGS]
    refs = {u[0]: u[1] for u in UNDERLYINGS}
    uw = [u[2] for u in UNDERLYINGS]
    types = [t[0] for t in TYPES]
    tw = [t[1] for t in TYPES]
    seen = set()
    for _ in range(count):
        kind = rnd.choices(types, tw)[0]
        und = rnd.choices(names, uw)[0]
        ref = refs[und]
        issuer = rnd.choices(ISSUERS, ISSUER_WEIGHTS)[0]
        year = rnd.choice([2026, 2027, 2027, 2027, 2028, 2028, 2029, 2030])
        month = rnd.choice([3, 6, 9, 12]) if year > 2026 else 12
        maturity = f'{year}-{month:02d}-{rnd.choice([18, 19, 20, 21])}'
        strike = None
        if kind == 'Knock-out':
            side = rnd.choice(['Long', 'Short'])
            strike = round_strike(ref * (1 - rnd.uniform(0.02, 0.3)) if side == 'Long' else ref * (1 + rnd.uniform(0.02, 0.3)))
            if rnd.random() < 0.7:
                maturity = None
            name = f'Turbo {side} {und} {num(strike)}' + ('' if maturity is None else f' {month:02d}/{str(year)[2:]}')
        elif kind == 'Optionsschein':
            side = rnd.choice(['Call', 'Put'])
            strike = round_strike(ref * rnd.uniform(0.7, 1.3))
            name = f'{side} {und} {num(strike)} {month:02d}/{str(year)[2:]}'
        elif kind == 'Faktor-Zertifikat':
            side = rnd.choice(['Long', 'Short'])
            name = f'Faktor {side} {rnd.choice([2, 3, 4, 5, 6, 8, 10, 15, 20])}x {und}'
            maturity = None
        elif kind == 'Discount-Zertifikat':
            strike = round_strike(ref * rnd.uniform(0.8, 1.05))
            name = f'Discount {und} {num(strike)} {month:02d}/{str(year)[2:]}'
        elif kind == 'Bonus-Zertifikat':
            strike = round_strike(ref * rnd.uniform(0.6, 0.9))
            name = f'Bonus {und} Barriere {num(strike)} {month:02d}/{str(year)[2:]}'
        elif kind == 'Aktienanleihe':
            strike = round_strike(ref * rnd.uniform(0.8, 1.0))
            name = f'Aktienanleihe {rnd.choice([4, 5, 6, 7, 8, 9, 10, 12])}% {und} {num(strike)} {month:02d}/{str(year)[2:]}'
        elif kind == 'Express-Zertifikat':
            name = f'Express {und} {month:02d}/{str(year)[2:]}'
        else:
            name = f'Index-Zertifikat {und}'
            maturity = None
        while True:
            body = 'QZ' + ''.join(rnd.choice(ALNUM) for _ in range(9))
            if body not in seen:
                seen.add(body)
                break
        yield {
            'isin': body + isin_check(body), 'wkn': 'QZ' + body[2:6], 'symbol': None, 'name': name, 'type': kind,
            'issuer': issuer, 'underlying': und, 'currency': 'EUR', 'venue': 'Frankfurt',
            'maturity': maturity, 'maturity_year': int(maturity[:4]) if maturity else None,
            'strike': strike, 'segment': 'Zertifikate & Hebelprodukte', 'synthetic': 1,
        }


COLS = ['isin', 'wkn', 'symbol', 'name', 'type', 'issuer', 'underlying', 'currency', 'venue', 'maturity',
        'maturity_year', 'strike', 'segment', 'synthetic']


def sql_value(v):
    if v is None:
        return 'NULL'
    if isinstance(v, (int, float)):
        return repr(v)
    return "'" + str(v).replace("'", "''") + "'"


def main():
    xetra, eurex, out = sys.argv[1:4]
    total = int(sys.argv[4]) if len(sys.argv) > 4 else 2_000_000
    os.makedirs(os.path.join(out, 'sql'), exist_ok=True)
    real = list(xetra_rows(xetra)) + list(eurex_rows(eurex))
    rows = real + list(test_rows(total - len(real)))
    db_path = os.path.join(out, 'instruments.sqlite')
    if os.path.exists(db_path):
        os.remove(db_path)
    db = sqlite3.connect(db_path)
    db.executescript(SCHEMA)
    db.executemany(f'INSERT INTO instruments(id,{",".join(COLS)}) VALUES ({",".join("?" * (len(COLS) + 1))})',
                   [[i + 1] + [r[c] for c in COLS] for i, r in enumerate(rows)])
    db.executescript(INDEXES)
    db.executescript(FTS)
    db.execute("INSERT INTO instruments_fts(instruments_fts) VALUES('rebuild')")
    db.executescript(FACETS)
    db.commit()
    # D1 import files: schema, indexes and the FTS table first (so no single huge statement runs on
    # D1), then rows in parts of PART rows (200 per INSERT), each part filling the FTS index for its
    # own id range; last the precomputed facet counts of the unfiltered search.
    part_rows, per_insert = 100_000, 200
    with open(os.path.join(out, 'sql', 'part-000.sql'), 'w') as f:
        f.write(SCHEMA + INDEXES + FTS)
    for p in range(0, len(rows), part_rows):
        last = min(p + part_rows, len(rows))
        with open(os.path.join(out, 'sql', f'part-{p // part_rows + 1:03d}.sql'), 'w') as f:
            for s in range(p, last, per_insert):
                chunk = rows[s:min(s + per_insert, last)]
                values = ',\n'.join('(' + ','.join([str(s + i + 1)] + [sql_value(r[c]) for c in COLS]) + ')'
                                    for i, r in enumerate(chunk))
                f.write(f'INSERT INTO instruments(id,{",".join(COLS)}) VALUES\n{values};\n')
            f.write('INSERT INTO instruments_fts(rowid, name, isin, wkn, symbol) '
                    f'SELECT id, name, isin, wkn, symbol FROM instruments WHERE id BETWEEN {p + 1} AND {last};\n')
    with open(os.path.join(out, 'sql', 'part-999-facets.sql'), 'w') as f:
        f.write(FACETS)
    print(json.dumps({'real': len(real), 'testData': len(rows) - len(real), 'total': len(rows)}))


if __name__ == '__main__':
    main()
