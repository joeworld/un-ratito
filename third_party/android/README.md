# Componentes del APK

El código propio conserva la licencia MIT del repositorio. Los textos de licencia de las dependencias se distribuyen junto con el APK en `assets/third_party`. Las licencias de modelos y diccionario son independientes del código.

| Componente | Versión | Licencia y fuentes |
| --- | --- | --- |
| Chaquopy | 17.2.0 / Python 3.12 | MIT; [fuentes](https://github.com/chaquo/chaquopy/tree/17.2.0); Python PSF |
| sherpa-onnx | 1.13.8 | Apache-2.0; [código y scripts de Android](https://github.com/k2-fsa/sherpa-onnx/tree/v1.13.8) |
| eSpeak NG incorporado en sherpa | ed530aa113046142eb5115cf2fc9157854d0ffe1 | GPL-3.0; [fuente correspondiente](https://github.com/csukuangfj/espeak-ng/tree/ed530aa113046142eb5115cf2fc9157854d0ffe1), archivo `espeak-ng-COPYING.txt` |
| Voz Davefx | es_ES medium | Ficha del corpus CC0 en `../davefx/MODEL_CARD`; [modelo adaptado para Android](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models) |
| ONNX Runtime incorporado en sherpa | 1.28.2 | MIT; [fuentes](https://github.com/microsoft/onnxruntime/tree/v1.28.2), licencia y avisos incluidos |
| Vosk | 0.3.75; español small 0.42 | Apache-2.0; [fuentes](https://github.com/alphacep/vosk-api), [modelo](https://alphacephei.com/vosk/models) |
| JNA | 5.18.1 | Apache-2.0 / LGPL-2.1-or-later; [fuentes y licencias](https://github.com/java-native-access/jna/tree/5.18.1) |
| AndroidX / Kotlin | versiones en `android/app/build.gradle` | Apache-2.0; [AndroidX](https://android.googlesource.com/platform/frameworks/support/), [Kotlin](https://github.com/JetBrains/kotlin) |
| pypdf | 7.0.1 | BSD-3-Clause; [fuentes](https://github.com/py-pdf/pypdf) |
| PyCryptodome | 3.21.0 | BSD / dominio público; [fuentes](https://github.com/Legrandin/pycryptodome/tree/v3.21.0) |

La distribución binaria que incorpora eSpeak NG está sujeta a su GPLv3. El repositorio y las fuentes enlazadas permiten obtener el código, las modificaciones y los scripts de construcción; no se modifica eSpeak NG. La licencia MIT del código propio no sustituye la GPL ni las licencias del resto de componentes. La firma privada no es necesaria para compilar e instalar una versión propia.

La licencia MIT y los avisos de ONNX Runtime se han obtenido del paquete oficial 1.32.0 instalado para escritorio; los avisos incluyen componentes adicionales que no forman parte de Android. La biblioteca Android empaquetada declara la versión 1.28.2.

Las versiones y huellas de los modelos y de sherpa-onnx están fijadas en `android/prepare.py`. Los audios originales y el diccionario mantienen la atribución de `../README.md` y `web/dictionary/LICENSE.txt`.
