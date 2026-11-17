#!/usr/bin/env python3
"""Compacta Wikcionario (Kaikki/eswiktionary), sin traducciones ni citas de terceros.

Uso: python3 generar_diccionario.py /ruta/raw-wiktextract-data.jsonl.gz
Los datos derivados se distribuyen con atribución y CC BY-SA 4.0.
"""
import argparse
import collections
import gzip
import hashlib
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHARDS = 64
SOURCE = 'https://kaikki.org/eswiktionary/raw-wiktextract-data.jsonl.gz'
LABELS = {
    'Spain': 'España', 'Argentina': 'Argentina', 'Bolivia': 'Bolivia',
    'Chile': 'Chile', 'Colombia': 'Colombia', 'Costa-Rica': 'Costa Rica',
    'Cuba': 'Cuba', 'Dominican-Republic': 'República Dominicana',
    'Ecuador': 'Ecuador', 'El-Salvador': 'El Salvador', 'Guatemala': 'Guatemala',
    'Honduras': 'Honduras', 'Mexico': 'México', 'Nicaragua': 'Nicaragua',
    'Panama': 'Panamá', 'Paraguay': 'Paraguay', 'Peru': 'Perú',
    'Puerto-Rico': 'Puerto Rico', 'Uruguay': 'Uruguay', 'Venezuela': 'Venezuela',
    'Latin-America': 'América Latina', 'Canary-Islands': 'Canarias',
    'Andalusia': 'Andalucía', 'colloquial': 'coloquial', 'informal': 'informal',
    'formal': 'formal', 'vulgar': 'vulgar', 'offensive': 'ofensivo',
    'derogatory': 'despectivo', 'pejorative': 'despectivo', 'figuratively': 'figurado',
    'figurative': 'figurado', 'archaic': 'arcaico', 'obsolete': 'en desuso',
    'outdated': 'en desuso', 'rare': 'poco frecuente', 'literary': 'literario',
    'humorous': 'humorístico', 'ironic': 'irónico', 'poetic': 'poético',
    'slang': 'jerga', 'dialectal': 'regional', 'regional': 'regional',
}
REGIONS = {'Argentina', 'Bolivia', 'Chile', 'Colombia', 'Costa-Rica', 'Cuba', 'Dominican-Republic', 'Ecuador', 'El-Salvador', 'Guatemala', 'Honduras', 'Mexico', 'Nicaragua', 'Panama', 'Paraguay', 'Peru', 'Puerto-Rico', 'Uruguay', 'Venezuela', 'Latin-America'}
OLD = {'archaic', 'obsolete', 'outdated', 'rare'}
WORD = re.compile(r"^[^\W\d_]+(?:[ '\-’][^\W\d_]+)*$", re.UNICODE)


def normalize(word):
    return ' '.join(unicodedata.normalize('NFC', word).lower().split())


def fold(word):
    return word.translate(str.maketrans('áéíóúü', 'aeiouu'))


def bucket(word):
    value = 2166136261
    for char in fold(word):
        value = ((value ^ ord(char)) * 16777619) & 0xffffffff
    return value % SHARDS


def valid(word):
    return 0 < len(word) <= 100 and bool(WORD.fullmatch(word))


def build(source, destination):
    entries = collections.defaultdict(lambda: {'s': [], 'r': set()})
    count = 0
    with gzip.open(source, 'rt', encoding='utf-8') as stream:
        for line in stream:
            row = json.loads(line)
            if row.get('lang_code') != 'es':
                continue
            word = normalize(row['word'])
            if not valid(word):
                continue
            count += 1
            item = entries[word]
            has_definition = False
            for sense in row.get('senses', []):
                refs = sense.get('form_of', []) + sense.get('alt_of', [])
                targets = {normalize(r['word']) for r in refs if r.get('word')}
                item['r'].update(t for t in targets if valid(t) and t != word)
                if targets:
                    continue
                gloss = ' '.join(sense.get('glosses', [])).strip()
                if not gloss or 'no-gloss' in sense.get('tags', []):
                    continue
                variant = re.fullmatch(r'Variante de ([^\W\d_]+)\.', gloss, re.UNICODE) or re.fullmatch(r'([^\W\d_]+) \(uso pronominal de \.\.\.\)\.?', gloss, re.UNICODE)
                if variant and normalize(variant[1]) != word:
                    item['r'].add(normalize(variant[1]))
                    continue
                has_definition = True
                tags = set(row.get('tags', []) + sense.get('tags', []))
                # Show Spain/general meanings first, keeping regional/old ones labelled.
                rank = (3 if row.get('pos') == 'name' else 0) + (2 if tags & OLD else 0) + (1 if tags & REGIONS and 'Spain' not in tags else 0)
                labels = list(dict.fromkeys(LABELS[t] for t in sorted(tags) if t in LABELS))
                labels += [t for t in sense.get('raw_tags', []) if t not in labels]
                item['s'].append((rank, [row.get('pos_title', 'Palabra'), gloss, ' · '.join(labels)]))
            if has_definition:
                for form in row.get('forms', []):
                    text = normalize(form.get('form', ''))
                    # Compound tenses are already interpretable word by word.
                    if valid(text) and ' ' not in text and text != word:
                        entries[text]['r'].add(word)

    supplements = json.loads((ROOT / 'diccionario_complementos.json').read_text())
    for word, content in supplements.items():
        entries[word]['s'].insert(0, (0, content['sense']))
        for form in content.get('forms', []):
            entries[form]['r'].add(word)

    # Discard broken references, not useful words; cycles are bounded by the reader.
    live = {word for word, item in entries.items() if item['s']}
    while True:
        new = {word for word, item in entries.items() if item['r'] & live} - live
        if not new:
            break
        live.update(new)
    shards = [{} for _ in range(SHARDS)]
    senses_count = headwords = 0
    for word in sorted(live):
        item = entries[word]
        senses, seen = [], set()
        for _, sense in sorted(item['s'], key=lambda pair: pair[0]):
            key = tuple(sense)
            if key not in seen:
                senses.append(sense)
                seen.add(key)
        refs = '|'.join(sorted(item['r'] & live))
        if senses:
            headwords += 1
            senses_count += len(senses)
            priority = min(rank for rank, _ in item['s'])
            value = [senses, refs, priority] if priority else ([senses, refs] if refs else [senses])
        else:
            value = refs
        if word in supplements:
            value = [senses, refs, 0, 'Un ratito']
        shards[bucket(word)][word] = value
    destination.mkdir(parents=True, exist_ok=True)
    total_bytes = 0
    for index, words in enumerate(shards):
        text = '/* Wikcionario / Kaikki · CC BY-SA 4.0 · ver LICENSE.txt */\n'
        text += f'RatitoDictionary.register({index},' + json.dumps(words, ensure_ascii=False, separators=(',', ':')) + ');\n'
        path = destination / f'{index:02d}.js'
        path.write_text(text, encoding='utf-8')
        total_bytes += path.stat().st_size
    manifest = {
        'source': SOURCE, 'sourceEdition': 'Wikcionario en español',
        'dumpDate': '2026-11-01', 'extractionDate': '2026-11-02',
        'sourceSha256': hashlib.file_digest(source.open('rb'), 'sha256').hexdigest(),
        'license': 'CC-BY-SA-4.0', 'shards': SHARDS, 'wordsAndForms': len(live),
        'headwords': headwords, 'originalSupplements': len(supplements), 'senses': senses_count, 'dataBytes': total_bytes,
        'changes': 'Solo español; definiciones, etiquetas y remisiones. Sin traducciones, imágenes, audio ni citas. Acepciones generales y de España primero; se conservan las demás con sus etiquetas. Formas flexionadas enlazadas a sus lemas; complementos originales identificados por entrada. Normalización y compactación en 64 fragmentos de carga diferida.',
    }
    (destination / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--output', type=Path, default=ROOT / 'web/dictionary')
    args = parser.parse_args()
    build(args.source, args.output)
