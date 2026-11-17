"""Genera el índice web y los audios con el mismo proceso que las frases."""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def prepare(audio=False):
    stories = json.loads((ROOT / 'historias.json').read_text(encoding='utf-8'))
    from speech import narration_groups
    entries = []
    for story in stories:
        for index, segment in enumerate(story['segments']):
            key = f'{story["id"]}-{index}'
            segment['audio'] = {speed: f'story-audio/{key}-{speed}.ogg' for speed in ('natural', 'slow')}
            entries.append({'id': key, 'phrase': segment['text']})
        story['narration'] = narration_groups(story['segments'])
        for index, group in enumerate(story['narration']):
            key = f'{story["id"]}-reading-{index}'
            group['audio'] = {speed: f'story-audio/{key}-{speed}.ogg' for speed in ('natural', 'slow')}
            entries.append({'id': key, 'phrase': group['phrase'], 'narration': True})
    (ROOT / 'web/stories.js').write_text('window.RATITO_STORIES = ' + json.dumps(stories, ensure_ascii=False) + ';\n', encoding='utf-8')
    if audio:
        from generar_audio import generate
        import tempfile
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'stories.json'
            source.write_text(json.dumps(entries, ensure_ascii=False), encoding='utf-8')
            generate(source=source, output=ROOT / 'web/story-audio')
    print(f'{len(stories)} historias · {len(entries)} fragmentos')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--audio', action='store_true')
    prepare(parser.parse_args().audio)
