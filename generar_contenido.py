"""Compila y valida las 1100 entradas conservando intactas las 500 originales."""
import json
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LEVELS = ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')


def original_entries():
    categories, entries = [], []
    category = None
    for line_number, raw in enumerate((ROOT / 'contenido.txt').read_text().splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith('#'):
            continue
        if line.startswith('@'):
            key, name, symbol = line[1:].split('|')
            category = {'id': key, 'name': name, 'symbol': symbol}
            categories.append(category)
            continue
        fields = [part.strip() for part in line.split('|')]
        assert category and len(fields) == 5 and all(fields), f'Línea {line_number}: formato incorrecto'
        phrase, meaning, a, b, register = fields
        assert register in ('C', 'I')
        entries.append({'id': len(entries) + 1, 'category': category['id'], 'phrase': phrase,
                        'meaning': meaning, 'dialogue': [a, b],
                        'register': 'Informal · con confianza' if register == 'I' else 'Uso cotidiano'})
    return categories, entries


def pronunciation_tips(phrase):
    text = phrase.lower()
    tips = ['El signo ˈ señala el acento principal: la siguiente vocal es tónica. Escucha y repite por grupos de sentido.']
    if any(x in text for x in ('rr', ' r')) or text.startswith('r'):
        tips.append('Distingue la r breve de «pero» y la vibración de «perro». Escucha cuál aparece en esta frase.')
    if any(x in text for x in ('z', 'ce', 'ci')):
        tips.append('Esta voz distingue /s/ de /θ/: «casa» y «caza» suenan diferentes. En España también existen otras pronunciaciones válidas.')
    if 'j' in text or 'ge' in text or 'gi' in text:
        tips.append('El sonido /x/, como en «gente», sale con aire por la parte posterior de la boca.')
    if '¿' in phrase:
        tips.append('Escucha la melodía de la pregunta: no todas las preguntas terminan con la voz hacia arriba.')
    if ',' in phrase or ';' in phrase:
        tips.append('Haz una pausa breve entre las ideas. Mantén unidas las palabras dentro de cada grupo.')
    return tips[:3]


def build():
    from piper.phonemize_espeak import EspeakPhonemizer
    categories, originals = original_entries()
    assert len(originals) == 500 and len(categories) == 20
    reference = json.loads((ROOT / 'tests/originales_v1.json').read_text())
    assert originals == reference, 'Las 500 entradas originales deben conservarse sin modificaciones.'
    metadata = json.loads((ROOT / 'metadatos_originales.json').read_text())
    assert len(metadata) == 500 and {e['id'] for e in metadata} == set(range(1, 501))
    metadata = {item['id']: item for item in metadata}
    entries = []
    for old in originals:
        meta = metadata[old['id']]
        assert not any(key in meta for key in ('phrase', 'meaning', 'dialogue', 'category'))
        entries.append({**old, 'originalRegister':old['register'], **meta})
    for level, start in [('C1', 501), ('C2', 801)]:
        extra = json.loads((ROOT / f'contenido_{level.lower()}.json').read_text())
        assert len(extra) == 300 and {e['id'] for e in extra} == set(range(start, start+300))
        assert all(e['level'] == level for e in extra)
        entries.extend(extra)
    entries.sort(key=lambda e:e['id'])
    valid_categories = {c['id'] for c in categories}
    seen = set()
    phonemizer = EspeakPhonemizer()
    for entry in entries:
        assert entry['category'] in valid_categories
        assert entry['level'] in LEVELS
        assert entry['register'] in ('Informal', 'Formal', 'Ambos')
        for field in ('phrase', 'meaning', 'english', 'usage', 'focus'):
            assert isinstance(entry[field], str) and entry[field].strip(), (entry['id'], field)
        assert len(entry['dialogue']) == 2 and all(isinstance(x,str) and x.strip() for x in entry['dialogue'])
        key=''.join(c for c in unicodedata.normalize('NFD', entry['phrase'].lower()) if c.isalnum())
        assert key not in seen, f'Duplicada: {entry["phrase"]}'
        seen.add(key)
        phonemes = phonemizer.phonemize('es', entry['phrase'])
        entry['ipa'] = ' '.join(''.join(part) for part in phonemes).strip()
        assert entry['ipa']
        entry['pronunciationTips'] = pronunciation_tips(entry['phrase'])
        entry['audio'] = {'natural':f'audio/{entry["id"]}-natural.ogg', 'slow':f'audio/{entry["id"]}-slow.ogg'}
        entry['nuance'] = entry.get('nuance') or None
        entry['alternative'] = entry.get('alternative') or None
    counts = {level:sum(e['level']==level for e in entries) for level in LEVELS}
    assert all(counts[level]>=25 for level in LEVELS)
    result = {'version':2, 'categories':categories, 'levels':list(LEVELS), 'counts':counts, 'entries':entries}
    payload = json.dumps(result,ensure_ascii=False,separators=(',',':'))
    (ROOT/'catalogo.json').write_text(payload)
    (ROOT/'web/data.js').write_text('/* Generado por generar_contenido.py */\n(function(root){const data='+payload+';if(typeof module==="object"&&module.exports)module.exports=data;else root.PHRASE_DATA=data;})(typeof globalThis!=="undefined"?globalThis:this);\n')
    print(f'Colección validada: {len(entries)} expresiones. {counts}')


if __name__ == '__main__':
    build()
