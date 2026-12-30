"""Generate factual effect-field metadata from Korg's public Trinity_FX.pdf.
Usage: python scripts/extract-fx.py research/Trinity_FX.pdf
Requires PyMuPDF. Source documents remain untracked; no editor code is reused.
"""
import json
import re
import sys
from pathlib import Path
import fitz

tables = {key: [] for key in ['1', '2', '4', 'MM', 'MR']}
pattern = re.compile(r'^(1¥:|2¥:|4¥:|MM|MR)\s+##\s+(.+?)\s+(\d{1,2})\s+(?:(\d)\s*(?:\.\.\.\s*(\d))?\s+)?(.+?)\s{2,}([0-9A-F]{2,4})\s+([0-9A-F]{2,4})\s+(.*)$')
unmatched = []
for page in fitz.open(sys.argv[1]):
    for line in page.get_text(sort=True).splitlines():
        if '##' not in line:
            continue
        match = pattern.match(line.strip())
        if not match:
            unmatched.append(line)
            continue
        family, name, offset, lowbit, highbit, label, minimum, maximum, display = match.groups()
        family = family[0] if '¥' in family else family
        group = next((g for g in tables[family] if g['name'] == name), None)
        if group is None:
            group = {'name': name, 'fields': []}
            tables[family].append(group)
        label = re.sub(r'\s+', ' ', label.strip())
        field = next((f for f in group['fields'] if f['label'] == label), None)
        if field is None:
            lo, hi = int(minimum, 16), int(maximum, 16)
            signed = lo > hi
            if signed:
                lo -= 2 ** (len(minimum) * 4)
            field = {'label': label, 'min': lo, 'max': hi, 'signed': signed, 'parts': [], 'display': re.sub(r'\s+', ' ', display.strip())}
            group['fields'].append(field)
        bit = int(lowbit) if lowbit else 0
        width = int(highbit) - bit + 1 if highbit else 1 if lowbit else 8
        field['parts'].append({'offset': int(offset), 'shift': bit, 'bits': width})

# Do not expose inconsistent fields from typographical errors in the source.
invalid = []
for family, groups in tables.items():
    for group in groups:
        for field in group['fields']:
            bits = sum(p['bits'] for p in field['parts'])
            valid = bits <= 24 and field['max'] < 2 ** (bits - int(field['signed'])) and field['min'] >= (-2 ** (bits-1) if field['signed'] else 0) and all(0 <= p['offset'] < 16 and 0 <= p['shift'] and p['shift'] + p['bits'] <= 8 for p in field['parts'])
            field['editable'] = valid
            if not valid:
                invalid.append(f"{family} / {group['name']} / {field['label']}")
assert {k:len(v) for k,v in tables.items()} == {'1':29,'2':52,'4':19,'MM':6,'MR':8}
target = Path('src/data/effects.json')
target.parent.mkdir(parents=True, exist_ok=True)
target.write_text(json.dumps(tables, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
print(json.dumps({'algorithms':sum(map(len,tables.values())), 'unmatched':unmatched, 'disabled_inconsistent_fields':invalid}, indent=2))
