# Componentes y datos externos

- `davefx/MODEL_CARD` y `davefx/voice.onnx.json`: ficha y configuración de la voz es_ES-davefx-medium. Fuente: https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_ES/davefx/medium. El corpus de voz se identifica como CC0 en su ficha. El modelo binario no se incluye en Git.
- `web/audio/`: audios generados localmente con esa voz y Piper 1.8.0 a partir de los textos propios de Un ratito. El manifiesto registra cada generación.
- `web/dictionary/`: datos adaptados de los autores de Wikcionario en español mediante Kaikki, más los complementos originales identificados en cada ficha. CC BY-SA 4.0; procedencia y licencia completa en su archivo `LICENSE.txt`.
- Piper: GPL-3.0, https://github.com/OHF-Voice/piper1-gpl. Vosk y su modelo español: Apache-2.0, https://alphacephei.com/vosk/. Se instalan o descargan por separado; las bibliotecas y modelos no se incluyen en Git.

La licencia MIT del código propio no sustituye las licencias anteriores.
