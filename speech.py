"""La misma voz local, con prosodia de frase o de bloque de narración."""
MAX_NARRATION = 1000


def narration_groups(segments):
    groups = []
    for index, segment in enumerate(segments):
        if (not groups or 'pauseAfter' in segments[index - 1] or groups[-1]['paragraph'] != segment['paragraph']
                or len(groups[-1]['phrase']) + len(segment['text']) + 1 > MAX_NARRATION):
            groups.append({'id': index, 'end': index + 1, 'paragraph': segment['paragraph'], 'phrase': segment['text']})
        else:
            groups[-1]['end'] = index + 1
            groups[-1]['phrase'] += ' ' + segment['text']
        if 'pauseAfter' in segment:
            groups[-1]['pauseAfter'] = segment['pauseAfter']
    return groups


def synthesize(voice, text, stream, speed='natural', narration=False):
    from piper import SynthesisConfig
    config = SynthesisConfig(length_scale=1.35 if speed == 'slow' else 1.0)
    if not narration:
        return voice.synthesize_wav(text, stream, syn_config=config)
    # Piper divide normalmente por oraciones. Un único conjunto de fonemas permite
    # conservar el contexto del párrafo y evita reiniciar la prosodia en cada frase.
    import numpy as np
    phonemes = []
    for sentence in voice.phonemize(text):
        if phonemes: phonemes.append(' ')
        phonemes.extend(sentence)
    data = voice.phoneme_ids_to_audio(voice.phonemes_to_ids(phonemes), config)
    if isinstance(data, tuple): data = data[0]
    peak = np.max(np.abs(data)) if len(data) else 0
    if peak > 1e-8: data = data / peak
    stream.setparams((1, 2, voice.config.sample_rate, 0, 'NONE', 'not compressed'))
    stream.writeframes(np.clip(data * 32767, -32768, 32767).astype(np.int16).tobytes())
