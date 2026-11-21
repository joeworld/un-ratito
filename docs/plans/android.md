# Plan de Android

**Estado:** implementación Android en pruebas. **Actualización:** 22 de noviembre de 2026.

La implementación y sus límites actuales están en [android/README.md](../../android/README.md). Se reutilizan la interfaz web y la biblioteca Python mediante Chaquopy; el contenedor usa WebView nativo y MediaPlayer/MediaSession. Esto sustituye las propuestas iniciales de Capacitor y Media3 que se conservan debajo como antecedente. El objetivo de compatibilidad es Android 8–17 en ARM de 64 bits, con WebView actualizado.

Este plan depende de la [base común](README.md). La primera entrega será una aplicación local instalable mediante APK desde el repositorio; Google Play no es un requisito inicial.

## Resultado esperado

Un ratito conservará su interfaz y sus 1.100 frases, diccionario, ejercicios, progreso y traducción opcional. Solo audio seguirá funcionando al usar otras aplicaciones o bloquear la pantalla. La práctica oral procesará la grabación en el teléfono.

## A1. Preparar el proyecto y comprobar la instalación

- [ ] Crear `mobile/` con Capacitor y el proyecto Android en Kotlin. Fijar versiones de dependencias y herramientas, incluido el SDK y Gradle, y documentar una compilación reproducible.
- [ ] Confirmar el teléfono de destino y seleccionar las versiones mínima y objetivo de Android según sus necesidades y las dependencias. No prometer compatibilidad con un dispositivo que todavía no se ha probado.
- [ ] Preparar los recursos desde `web/` y abrir la aplicación sin servidor local, puertos ni URL de desarrollo. Mantener la carga por fragmentos del diccionario.
- [ ] Revisar las bibliotecas nativas de reconocimiento: ABI, compatibilidad con los tamaños de página exigidos por los dispositivos objetivo y licencias. Medir tamaño, memoria y tiempo de arranque.
- [ ] Construir un APK de desarrollo e instalarlo en un teléfono real y en un emulador. Abrirlo en modo avión antes de conectar las funciones nativas.

La [preparación oficial de Capacitor](https://capacitorjs.com/docs/getting-started/environment-setup) consultada corresponde a la versión 8 y requiere Node.js 22 o posterior. Al implementar se fijará una combinación compatible de Capacitor, Android Studio, JDK y SDK, sin actualizar dependencias de forma automática.

**Salida:** proyecto compilable y contenido completo disponible localmente. Todavía no equivale a una versión terminada.

## A2. Guardar el progreso y adaptar la navegación

- [ ] Conectar el adaptador común con un archivo de estado privado de la aplicación. Aplicar validación, escritura atómica y recuperación compatibles con `storage.py`.
- [ ] Comprobar que una actualización conserva favoritas, aprendidas, nivel, vista y ajustes de escucha. Diferenciar actualizar de desinstalar: no prometer que una desinstalación conserve los datos locales.
- [ ] Adaptar el botón Atrás: cerrar primero el diccionario o el detalle abierto y después salir de la pantalla correspondiente.
- [ ] Ajustar barras del sistema, teclado y orientación. Probar selección de palabras con pulsación prolongada, sin abrir el diccionario al desplazar la página accidentalmente.
- [ ] Mantener los controles de audio visibles en compacto y ampliado; probar teléfono estrecho, horizontal y tableta, incluyendo texto ampliado y TalkBack.

**Salida:** todas las secciones funcionan con el mismo progreso antes y después de cerrar y volver a abrir.

## A3. Reproducción nativa en segundo plano

Implementar un reproductor con **Media3/ExoPlayer** dentro de un **`MediaSessionService`**, accesible desde el puente de Capacitor. Android documenta esta separación para que el audio continúe fuera de la actividad; requiere declarar el servicio y los permisos de servicio en primer plano para reproducción multimedia. Véase [reproducción en segundo plano con Media3](https://developer.android.com/media/media3/session/background-playback).

- [ ] Llevar al servicio la cola de cinco frases, las tres repeticiones, las pausas y el contador de vueltas. Aplicar el contrato y los casos de prueba comunes.
- [ ] Reutilizar los OGG actuales tras comprobar su reproducción en los dispositivos objetivo; mantener la voz y la versión lenta. Conservar el tono a 1,15×.
- [ ] Ejecutar los silencios con una pista/planificación nativa que conserve el tiempo restante al pausar. Su duración no debe cambiar al acelerar la frase. No depender de temporizadores del WebView.
- [ ] Exponer reproducir, pausar, reanudar, detener y siguiente en la aplicación, con los controles disponibles en la notificación y pantalla de bloqueo. Mostrar la frase actual como información multimedia.
- [ ] Gestionar foco de audio, llamadas, otros reproductores y desconexión de auriculares. Pausar cuando proceda y evitar reanudaciones inesperadas.
- [ ] Recuperar el estado del servicio al volver a la aplicación o reconstruir la actividad, sin duplicar audio. Tras «Detener», liberar el reproductor y terminar el servicio cuando ya no sea necesario.
- [ ] Probar el cambio de fecha mientras la interfaz está suspendida y la actualización de nivel con una sesión pausada.
- [ ] No iniciar audio al encender el teléfono, abrir la aplicación o recuperar un proceso detenido por el sistema. Un cierre forzado del sistema no se tratará como una sesión garantizada en segundo plano.

**Salida:** escucha durante al menos 30 minutos y dos ciclos completos con pantalla bloqueada, con controles coherentes al volver y sin repeticiones omitidas.

## A4. Práctica oral local

Usar la integración nativa de Vosk para Android, con versión concreta del AAR y el modelo español existente. Vosk proporciona [integración Android](https://alphacephei.com/vosk/android) y distribuye su [biblioteca Android en Maven Central](https://alphacephei.com/vosk/install); el paquete Python de escritorio no se copiará al teléfono.

- [ ] Incluir en el paquete inicial `vosk-model-small-es-0.42`, verificando la procedencia y el SHA-256 de [modelos.json](../../modelos.json) durante la compilación. No incluir el modelo de síntesis de Piper, porque los audios ya están generados.
- [ ] Preparar el modelo en almacenamiento privado si Vosk necesita archivos extraídos. Comprobar el espacio disponible, evitar copias permanentes innecesarias y mostrar solo «Preparando la práctica oral…» cuando haga falta.
- [ ] Pedir permiso de micrófono únicamente al iniciar una toma. Ofrecer una acción para volver a intentarlo o abrir ajustes si el permiso está bloqueado.
- [ ] Capturar audio mediante `AudioRecord`, con formato compatible con el reconocedor; comprobar frecuencia real y remuestrear si corresponde. Analizar en un hilo de trabajo.
- [ ] Pausar cualquier reproducción antes de grabar. Mantener el límite de 30 segundos y cancelar al salir, bloquear la pantalla o recibir una interrupción; no grabar en segundo plano.
- [ ] Adaptar la comparación de `pronunciation.py` y contrastarla con los casos comunes. Mantener la explicación de que se comparan palabras y no se califica el acento.
- [ ] Conservar una toma reproducible solo durante el panel activo y eliminar archivos temporales tras analizar o cancelar, también después de un cierre inesperado.
- [ ] Diferenciar silencio, frase no reconocida, permiso denegado y componente ausente o dañado. Proponer una solución concreta sin una recomendación genérica de reinstalación.

**Salida:** grabar, analizar, comparar y escuchar una frase en modo avión, tras un arranque en frío, sin bloqueos de interfaz ni archivos de voz persistentes.

## A5. Validación y distribución

| Área | Comprobación mínima |
| --- | --- |
| Contenido | Las 1.100 frases y ambos audios por frase están presentes; filtros, ejercicios y diccionario funcionan sin red. |
| Reproductor | Tres repeticiones, siguiente durante frase/pausa, pausa a mitad de silencio, cambios de velocidad y vuelta al primer elemento. |
| Segundo plano | Pantalla bloqueada, otra aplicación, actividad recreada, auriculares Bluetooth, llamada y retirada de auriculares. Registrar las restricciones observadas del fabricante. |
| Calendario | Medianoche, zona horaria, horario de verano y cambio de nivel; mismo resultado que `web/core.js`. |
| Micrófono | Permiso aceptado/denegado, silencio, interrupción, duración máxima, cancelación y varios intentos seguidos. |
| Estado | Cierre del proceso, poco espacio, archivo corrupto y actualización sobre una instalación anterior sin pérdida de progreso. |
| Interfaz | Teléfono y tableta, orientación, texto grande, TalkBack, foco y teclado; inglés oculto al abrir cada frase. |
| Privacidad | Recursos locales, ausencia de tráfico de voz y eliminación de las tomas; secretos y progreso fuera del paquete y del repositorio. |

- [ ] Añadir pruebas del puente y del reproductor nativo a la integración continua, con pruebas de interfaz en emulador. Las pruebas de micrófono y segundo plano en dispositivos reales siguen siendo necesarias.
- [ ] Generar un APK de publicación firmado con una clave estable, bajo control del propietario del proyecto. Guardar una copia segura de esa clave fuera de Git para permitir actualizaciones futuras.
- [ ] Documentar las versiones y dispositivos probados, tamaño de descarga, espacio de instalación, licencias y pasos de instalación/actualización.
- [ ] Publicar en una versión de `joeworld/un-ratito` el APK y su SHA-256. No incluir claves de firma ni credenciales en archivos de compilación.
- [ ] Si posteriormente se decide publicar en Google Play, preparar el AAB, las declaraciones y las pruebas exigidas entonces como una fase aparte.

**Finalización:** APK instalable y actualizable, con todas las comprobaciones anteriores registradas. Los fallos pendientes de audio o micrófono impiden anunciar la versión como completa.
