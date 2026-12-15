"""Independent control extraction: stdlib OOXML + Decimal, no application code."""
import datetime as dt
import decimal
import hashlib
import json
import pathlib
import posixpath
import xml.etree.ElementTree as ET
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
FILE = ROOT / 'Restaurant chain dummy data Sep-Nov 2026.xlsx'
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
D = decimal.Decimal

def paise(value):
    return int((D(str(value or 0)) * 100).quantize(D('1'), rounding=decimal.ROUND_HALF_UP))

def day(value):
    if isinstance(value, D):
        return (dt.datetime(1899, 12, 30) + dt.timedelta(days=float(value))).date().isoformat()
    for pattern in ('%d-%m-%Y', '%d/%m/%y', '%d %b %Y', '%Y-%m-%d'):
        try:
            return dt.datetime.strptime(str(value), pattern).date().isoformat()
        except ValueError:
            pass
    raise ValueError('Unexpected date: ' + str(value))

with zipfile.ZipFile(FILE) as z:
    ss = ET.fromstring(z.read('xl/sharedStrings.xml'))
    strings = [''.join(x.itertext()) for x in ss]
    rels = {r.attrib['Id']: r.attrib['Target'] for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
    sheets = {}
    for sheet in ET.fromstring(z.read('xl/workbook.xml')).find('m:sheets', NS):
        target = rels[sheet.attrib['{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id']]
        part = target.lstrip('/') if target.startswith('/') else posixpath.normpath('xl/' + target)
        rows = []
        for row in ET.fromstring(z.read(part)).find('m:sheetData', NS):
            values = {}
            for cell in row:
                v = cell.find('m:v', NS)
                if v is None or v.text is None:
                    value = None
                elif cell.attrib.get('t') == 's':
                    value = strings[int(v.text)]
                elif cell.attrib.get('t') in ('str', 'e'):
                    value = v.text
                else:
                    value = D(v.text)
                values[''.join(c for c in cell.attrib['r'] if c.isalpha())] = value
            if values:
                rows.append((int(row.attrib['r']), values))
        sheets[sheet.attrib['name']] = rows

sales = [r for n, r in sheets['Daily sales'] if n > 1 and r.get('A')]
payouts = [r for n, r in sheets['Aggregator payouts'] if n > 1 and r.get('A')]
invoices = [r for n, r in sheets['Purchase invoices'] if n > 1 and r.get('A')]
bank = [r for n, r in sheets['Bank statement'] if n > 1 and r.get('A')]
outlets = {r['G']: r['B'] for n, r in sheets['Outlets'] if n > 1 and r.get('G')}
outlets.update({r['F']: r['B'] for n, r in sheets['Outlets'] if n > 1 and r.get('F')})
reference = {'sha256': hashlib.sha256(FILE.read_bytes()).hexdigest(), 'sales': {}, 'payouts': {}, 'vendors': {}}
for month in ('2026-09', '2026-10', '2026-11'):
    current = [r for r in sales if day(r['A']).startswith(month)]
    reference['sales'][month] = {
        'total': sum(paise(r['K']) for r in current),
        'orders': sum(int(r['G']) for r in current),
        'outlets': {name: sum(paise(r['K']) for r in current if r['E'] == name) for name in sorted(set(r['E'] for r in sales))},
        'channels': {name: sum(paise(r['K']) for r in current if r['F'] == name) for name in sorted(set(r['F'] for r in sales))},
    }
    reference['payouts'][month] = {}
    for aggregator in ('Zomato', 'Swiggy'):
        selected = [r for r in payouts if r['B'] == aggregator and day(r['N']).startswith(month)]
        def payout_totals(rows):
            return {'received': sum(paise(r.get('O')) for r in rows), 'expected': sum(paise(r['M']) for r in rows), 'net': sum(paise(r['G']) for r in rows)}
        totals = payout_totals(selected)
        totals['outlets'] = {name: payout_totals([r for r in selected if outlets[r['C']] == name]) for name in sorted(set(outlets.values()))}
        reference['payouts'][month][aggregator] = totals
for vendor in sorted(set(r['C'] for r in invoices)):
    bills = [r for r in invoices if r['C'] == vendor]
    reference['vendors'][vendor] = {
        'balance': sum(paise(r['N']) - paise(r['P']) for r in bills),
        'overdue': sum(paise(r['N']) - paise(r['P']) for r in bills if day(r['O']) < '2026-11-30'),
    }
reference['outstanding'] = sum(v['balance'] for v in reference['vendors'].values())
reference['overdue'] = sum(v['overdue'] for v in reference['vendors'].values())
reference['vendorCount'] = sum(v['balance'] > 0 for v in reference['vendors'].values())
reference['overdueVendorCount'] = sum(v['overdue'] > 0 for v in reference['vendors'].values())
reference['bankClosing'] = paise(bank[-1]['G'])
reference['afterOverduePayment'] = reference['bankClosing'] - reference['overdue']
reference['afterAllPayments'] = reference['bankClosing'] - reference['outstanding']
reference['cateringOutstanding'] = sum(paise(r['L']) - paise(r['O']) for n, r in sheets['Catering invoices'] if n > 1 and r.get('A'))
reference['advanced'] = {'salesWithoutCatering': {}, 'overdueLargeByCategory': {}, 'pettyWhitefieldNovember': {'total': 0, 'noBill': 0}}
reference['advanced']['outletChannelSales'] = {}
for month in ('2026-09', '2026-10', '2026-11'):
    selected = [r for r in sales if day(r['A']).startswith(month)]
    reference['advanced']['outletChannelSales'][month] = {name: {channel: sum(paise(r['K']) for r in selected if r['E'] == name and r['F'] == channel) for channel in sorted(set(r['F'] for r in selected))} for name in sorted(set(r['E'] for r in selected))}
unpaid = [r for r in invoices if paise(r['N']) - paise(r['P']) > 0]
reference['advanced']['oldestUnpaid'] = [{'id': r['A'], 'due': day(r['O']), 'balance': paise(r['N']) - paise(r['P'])} for r in sorted(unpaid, key=lambda r: day(r['O']))[:5]]
reference['advanced']['unpaidDateRanges'] = {category: {'first': min(day(r['O']) for r in unpaid if r['G'] == category), 'last': max(day(r['O']) for r in unpaid if r['G'] == category), 'count': sum(r['G'] == category for r in unpaid)} for category in sorted(set(r['G'] for r in unpaid))}
for month in ('2026-09', '2026-10', '2026-11'):
    rs = [r for r in sales if day(r['A']).startswith(month) and r['F'] != 'Catering']
    reference['advanced']['salesWithoutCatering'][month] = {name: sum(paise(r['K']) for r in rs if r['E'] == name) for name in sorted(set(r['E'] for r in rs))}
for r in invoices:
    balance = paise(r['N']) - paise(r['P'])
    if balance > 5000000 and day(r['O']) < '2026-10-31':
        category = r['G']
        bucket = reference['advanced']['overdueLargeByCategory'].setdefault(category, {'outstanding': 0, 'invoices': 0})
        bucket['outstanding'] += balance
        bucket['invoices'] += 1
for n, r in sheets['Petty cash']:
    if n > 1 and r.get('A') and day(r['A']).startswith('2026-11') and r.get('B') in ('Whitefield', 'BLR04'):
        reference['advanced']['pettyWhitefieldNovember']['total'] += paise(r['E'])
        if r.get('F') == 'No':
            reference['advanced']['pettyWhitefieldNovember']['noBill'] += paise(r['E'])
output = ROOT / 'tests' / 'fixtures' / 'workbook-reference.json'
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(json.dumps(reference, indent=2) + '\n', encoding='utf-8')
print('Independent OOXML + Decimal reference saved:', output)
print('Outstanding:', reference['outstanding'], 'paise; overdue:', reference['overdue'], 'paise')
