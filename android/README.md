# Un Ratito para Android

La aplicación reutiliza `web/` y la biblioteca Python del escritorio. No necesita un servidor, un ordenador encendido ni una cuenta para estudiar.

[Descargar APK 0.1.2](https://github.com/joeworld/un-ratito/releases/tag/android-v0.1.2), aproximadamente **255 MB** (243 MiB). Corrige la selección de Guardadas y el audio de las lecturas, y añade el ciclo continuo a Mis notas.

## Compatibilidad

- Android 8.0 (API 26) o posterior, hasta Android 17 (API 37).
- Móviles y tabletas **ARM de 64 bits** (`arm64-v8a`). El APK de distribución no sirve para dispositivos de 32 bits.
- Android System WebView actualizado. Las imágenes antiguas de Android pueden incluir una versión demasiado vieja; la aplicación solicita actualizarla cuando falta el puente seguro.
- Compatibilidad de las bibliotecas nativas con páginas de memoria de 16 KB, además de las habituales de 4 KB.
- Reserva aproximadamente 1 GB libre para instalar y preparar las voces. Los documentos y la caché de audio necesitan espacio adicional.

Incluye las 1.100 frases, los audios, el diccionario, tres lecturas, notas, favoritas, familias de frases, PDF/Word, edición de pausas y práctica oral local. La ayuda de Claude conserva su conexión opcional; añade tu clave en el móvil si quieres utilizarla. La clave del ordenador no se incluye en el APK ni se transfiere automáticamente.

Los datos son independientes en cada dispositivo. Instalar una actualización con la misma firma conserva el progreso. Desinstalar la aplicación borra su biblioteca y sus ajustes. Esta versión no sincroniza ni exporta la biblioteca del móvil.

## Audio y privacidad

El reproductor compartido envía su lista y sus ajustes a un servicio de Android. Las repeticiones y las pausas utilizan el reloj de reproducción nativo, también con la pantalla bloqueada, sin depender de temporizadores de JavaScript. La notificación permite pausar, reanudar, avanzar, retroceder y detener. Una interrupción temporal pausa la escucha y la reanuda cuando Android devuelve el sonido. Una pausa manual, desconectar los auriculares o ceder el sonido de forma permanente a otra aplicación requiere reanudar manualmente.

El servicio conserva un punto de recuperación privado de la lista activa. Si Android recupera el proceso y vuelve a crear el servicio, puede continuar en la misma frase, repetición y vuelta. Pausar, detener o terminar cancela esa recuperación automática; abrir la aplicación o reiniciar el dispositivo no inicia la escucha. Los puntos de recuperación caducan a las 24 horas.

En **Ajustes → Con la pantalla apagada** hay un acceso a los ajustes de Android. Si el fabricante interrumpe el audio, permite la batería en segundo plano o elige «Sin restricciones» para Un Ratito. El nombre exacto varía entre versiones y fabricantes; no se solicita una excepción de batería automáticamente.

La misma voz Davefx lee las notas y los documentos en el teléfono mediante sherpa-onnx. Vosk compara las palabras del micrófono sin enviar la grabación a internet. El permiso se solicita al pulsar el botón de práctica. La grabación se cancela al salir de la pantalla de la aplicación.

PDF y DOCX se seleccionan con el explorador de Android; no se pide acceso general a los archivos. Se conservan los límites compartidos de 100 MB, 1.000 páginas y 2 millones de caracteres. Un PDF escaneado necesita reconocimiento de texto previo. Un documento grande o complejo puede requerir dividirlo si supera la memoria disponible en el teléfono. La extracción se ejecuta fuera del hilo de la interfaz; Android no puede ejecutar el subproceso de Python usado en el escritorio.

## Construir

Se necesita JDK 21, Python 3.12, Android Command-line Tools actuales (las versiones antiguas no interpretan correctamente los niveles 37.x) y Android SDK con `platforms;android-37.0` y `build-tools;37.0.0`.

```sh
python android/prepare.py
android/gradlew -p android -PratitoAbi=arm64-v8a assembleRelease
python android/check_apk.py android/app/build/outputs/apk/release/app-release-unsigned.apk
```

`prepare.py` descarga los modelos y el AAR con versiones y SHA-256 fijados. Solo copia código y recursos del repositorio: nunca copia `estado.json`, documentos personales, claves ni grabaciones. Sin `ratitoAbi`, la compilación de desarrollo incluye también `x86_64` para las pruebas.

La configuración limita Gradle a 1,5 GB y dos trabajadores. No ejecutes varios emuladores a la vez en un ordenador con 16 GB de RAM. El flujo de GitHub construye primero y después inicia un único emulador por equipo, con 2 GB para Android 8 y 4 GB para la imagen reciente de 16 KB.

## Comprobaciones

- `node --test tests/*.test.cjs`: contrato compartido y puente Android.
- `android/check_apk.py`: alineación ELF de todas las bibliotecas, requisito para 16 KB.
- GitHub Actions, Android 8: biblioteca Python, síntesis, Vosk y almacén seguro. Su imagen original incluye un WebView obsoleto, por eso las pruebas completas de interfaz se ejecutan en Android actual.
- GitHub Actions, Android 16: seis minutos con pantalla apagada, Doze forzado, interfaz destruida y lista de Guardadas en bucle; interrupciones temporales, pausa manual y recuperación al recrear el servicio. Esta última prueba recrea el servicio, no simula una política de cierre específica de Lenovo.
- GitHub Actions, Android 16 y 17: cambios repetidos entre Hoy y Guardadas, selección de frases y reapertura de la interfaz; las tres historias en los tres modos, audio natural y lento; notas en bucle, fin de la escucha y persistencia del ajuste.
- GitHub Actions, Android 17 con 16 KB: interfaz real, audio con la actividad en segundo plano, repeticiones, pausa, selección, notas, PDF, voz, persistencia y almacén seguro. Se desactiva la red del emulador antes de estudiar.

Las pruebas de emulador no sustituyen una comprobación de micrófono, auriculares Bluetooth, calidad percibida de la voz y ahorro de batería en un teléfono físico. Algunos fabricantes restringen las aplicaciones en segundo plano; permite la reproducción en segundo plano en sus ajustes si interrumpen el audio.

## Firma y publicación

El flujo de GitHub produce un APK de distribución sin firmar cuando se publica una etiqueta `android-v*`. La firma se realiza localmente con `apksigner`; la clave privada no se sube al repositorio ni a GitHub Secrets. Conserva una copia privada de esa clave y su contraseña para poder instalar futuras actualizaciones sobre la misma aplicación.

Publica únicamente el APK firmado, su huella SHA-256, el certificado público y las fuentes correspondientes. No publiques el keystore ni su contraseña. El identificador estable es `es.unratito.app`.

## Decisiones técnicas

Se usa WebViewAssetLoader con origen HTTPS local y WebMessage con origen permitido. La biblioteca sigue siendo Python, integrada con Chaquopy, para evitar duplicar las validaciones de documentos, notas y familias. La reproducción usa `MediaPlayer`, `MediaSession` y un servicio de primer plano de Android; el contrato y los controles de `RatitoAudio.Player` siguen siendo los mismos. No se utiliza Capacitor ni Media3 en esta primera implementación.

Referencias: [Chaquopy](https://chaquo.com/chaquopy/doc/current/android.html), [Android 17](https://developer.android.com/about/versions/17/setup-sdk), [audio en segundo plano](https://developer.android.com/media/platform/mediaplayer/background), [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/tree/v1.13.8), [Vosk](https://alphacephei.com/vosk/android).
