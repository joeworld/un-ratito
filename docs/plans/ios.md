# Plan de iOS

**Estado:** pendiente de implementación y de pruebas de viabilidad nativa. **Fecha:** 17 de noviembre de 2026.

Este plan depende de la [base común](README.md). La interfaz y el contenido pueden compartirse; el audio en segundo plano, el micrófono y la distribución necesitan integración específica de iOS.

## Resultado esperado y requisitos

Una aplicación para iPhone que conserve el aprendizaje local, la traducción opcional y Solo audio con pantalla bloqueada. La misma interfaz se adaptará a iPad; solo se anunciará compatibilidad con iPad después de probarla.

La [documentación de Capacitor para iOS](https://capacitorjs.com/docs/ios) consultada corresponde a la versión 8, usa WKWebView y señala iOS 15 o posterior y Xcode 26 o posterior. La versión mínima definitiva se decidirá después de comprobar dispositivos, bibliotecas y reconocimiento. Compilar iOS requiere un entorno macOS con Xcode, propio o remoto; véase la [preparación del entorno](https://capacitorjs.com/docs/getting-started/environment-setup). Para validar micrófono y reproducción bloqueada también se necesita un iPhone físico.

## I0. Resolver las pruebas de viabilidad antes de prometer funciones

### Audio y formato

- [ ] Abrir recursos locales y reproducir los OGG actuales en la versión mínima de iOS propuesta, tanto en la interfaz como en el reproductor nativo.
- [ ] Si el formato no es compatible, convertir las grabaciones existentes a AAC/M4A durante la compilación y generar un mapa de recursos. No sintetizar otra voz ni cambiar el contenido original.
- [ ] Empaquetar solo los formatos necesarios para iOS, mantener `web/audio/` como fuente y comprobar duración, calidad, versión lenta y tamaño resultante.
- [ ] Probar una frase, tres repeticiones y pausas largas con pantalla bloqueada, antes de completar toda la interfaz nativa.

### Reconocimiento sin conexión

**No se puede dar por hecho que la integración Vosk de escritorio o Android funcione directamente en iOS.** La [documentación oficial de instalación de Vosk](https://alphacephei.com/vosk/install) indica que su compilación iOS está disponible previa solicitud. Esa disponibilidad es una dependencia pendiente, no una función ya resuelta.

| Opción | Comprobación necesaria | Criterio para elegirla |
| --- | --- | --- |
| Vosk nativo | Obtener una integración iOS mantenible, confirmar licencia, arquitectura, compilación y compatibilidad con el modelo español actual. | Reconocimiento local comprobado en los dispositivos objetivo, con tamaño y rendimiento aceptables. |
| Reconocimiento local de Apple | Comprobar `es-ES`, disponibilidad del idioma y `supportsOnDeviceRecognition`; establecer `requiresOnDeviceRecognition = true`. | Funciona sin red en los dispositivos admitidos y sus requisitos de preparación están documentados. |
| Otra biblioteca local | Evaluar solo si las anteriores no cumplen; medir tamaño, precisión, licencia, memoria y consumo. | Mantiene la privacidad y el presupuesto de descarga acordado; cualquier cambio importante de alcance se decide antes de incorporarla. |

La propiedad de Apple [requiresOnDeviceRecognition](https://developer.apple.com/documentation/speech/sfspeechrecognitionrequest/requiresondevicerecognition) solo garantiza la petición local cuando [supportsOnDeviceRecognition](https://developer.apple.com/documentation/speech/sfspeechrecognizer/supportsondevicerecognition) lo admite. Si no está disponible, la aplicación debe impedir esa ruta y explicar cómo recuperar la práctica, **sin recurrir a reconocimiento en la nube**.

- [ ] Probar español de España en modo avión y después de reiniciar, incluyendo una instalación nueva. Identificar cualquier recurso del sistema que deba descargarse previamente.
- [ ] Registrar motor, dispositivos y versiones probados, tamaño, latencia y restricciones. No presentar la disponibilidad local de Apple como universal.
- [ ] Elegir una ruta mantenible antes de integrar toda la práctica oral. Si no existe una que cumpla los requisitos, mantener esta parte pendiente y documentar el bloqueo; el resto puede avanzar, pero la versión no tendrá todavía todas las funciones.

**Salida de I0:** decisión escrita sobre formato de audio y reconocimiento, con resultados de pruebas reales. No se incluye contratar servicios ni contactar a proveedores como parte de la creación de estos planes.

## I1. Empaquetar la interfaz y el progreso

- [ ] Crear el proyecto iOS de Capacitor en `mobile/ios/` y el puente Swift del adaptador común. Fijar versiones y documentar la compilación.
- [ ] Copiar los recursos desde la fuente compartida, con manifiesto, huellas y licencias. Mantener la política de contenido y evitar URL de desarrollo o dependencias externas en ejecución.
- [ ] Guardar estado versión 2 en almacenamiento privado, con validación, sustitución atómica y recuperación; conservar la selección diaria, favoritas y ajustes al actualizar.
- [ ] Mantener el inglés oculto al abrir cada frase y el diccionario en español por defecto.
- [ ] Ajustar áreas seguras, teclado, selección táctil, orientación y texto ampliado. Probar VoiceOver y reducción de movimiento.
- [ ] En iPad, comprobar la vista ampliada, la opción compacta y la multitarea con ventanas de distintos tamaños. Evitar anchuras mínimas que desborden una ventana estrecha.

**Salida:** aplicación local navegable con todos los recursos y progreso persistente, sin depender del servidor de escritorio.

## I2. Reproducción nativa con pantalla bloqueada

Implementar el reproductor en Swift con AVPlayer/AVQueuePlayer, `AVAudioSession`, información multimedia y controles remotos. La categoría [AVAudioSession playback](https://developer.apple.com/documentation/avfaudio/avaudiosession/category-swift.struct/playback), junto con el modo de audio en segundo plano, permite mantener la reproducción al bloquear la pantalla.

- [ ] Activar la sesión de audio al iniciar una escucha solicitada por el usuario y declarar el modo de audio en segundo plano. No activar sonido al arrancar la aplicación.
- [ ] Mantener en código nativo la cola, repetición, vuelta, fase y tiempo restante. Usar audio silencioso o una planificación compatible con la sesión nativa para las pausas; comprobarlo con el WebView suspendido.
- [ ] Aplicar el contrato común: tres escuchas, cinco frases, bucle, pausa/reanudación, siguiente, velocidad y pausas guardadas. Los silencios no se aceleran con la voz.
- [ ] Integrar `MPNowPlayingInfoCenter` y `MPRemoteCommandCenter` para mostrar la frase y aceptar controles de reproducción fuera de la aplicación.
- [ ] Al volver al primer plano, consultar el estado nativo sin recrear la cola ni reproducir una segunda pista. Probar la actualización de fecha local mientras la interfaz está suspendida.
- [ ] Gestionar llamadas, cambios de ruta, auriculares y otras sesiones de audio. Detener o pausar de forma coherente, sin reanudaciones inesperadas.
- [ ] Al detener, liberar recursos y desactivar la sesión cuando corresponda. No simular actividad permanente fuera de una escucha iniciada por el usuario.

**Salida:** al menos 30 minutos y dos ciclos completos con la pantalla bloqueada, incluyendo pausas y controles remotos. No se promete continuidad después de que el usuario fuerce el cierre, el sistema termine el proceso o el dispositivo se apague.

## I3. Integrar la práctica oral elegida

- [ ] Pedir permiso de micrófono al pulsar «Grabar mi voz». Añadir una explicación breve en español en `NSMicrophoneUsageDescription`; si se elige Apple Speech, incluir también su permiso y descripción de uso.
- [ ] Pausar Solo audio y cualquier toma en reproducción antes de cambiar a la sesión de grabación. Capturar con AVAudioEngine o la API que requiera el motor elegido y procesar fuera del hilo principal.
- [ ] Mantener el límite de 30 segundos. Cancelar al salir del panel, cambiar de frase, bloquear la pantalla o recibir una interrupción; no mantener el micrófono activo en segundo plano.
- [ ] Aplicar la comparación de palabras con los casos compartidos. Mantener resultados orientativos, sin puntuaciones que pretendan medir el acento.
- [ ] Eliminar archivos temporales al terminar o cancelar y al recuperar una sesión interrumpida; excluirlos de las copias de seguridad. La escucha de la toma solo conservará datos en memoria mientras esté abierto el panel.
- [ ] Mostrar mensajes distintos para permiso denegado, captura vacía, interrupción y reconocimiento local no disponible. Ofrecer una acción concreta cuando exista.
- [ ] Revisar las declaraciones de privacidad y los manifiestos exigidos por las dependencias elegidas. No incorporar analítica ni transmitir grabaciones para completar una función que falle localmente.

**Salida:** práctica completa en un iPhone real sin conexión, con comprobaciones de privacidad y un comportamiento claro si falta una capacidad local.

## I4. Pruebas y distribución

| Área | Comprobación mínima |
| --- | --- |
| Recursos | Catálogo íntegro, dos velocidades por frase, fonética, ejercicios, selección de palabras y diccionario en modo avión. |
| Audio | Tres repeticiones y cinco frases por vuelta; pausa a mitad de frase/silencio, siguiente, velocidad, medianoche y cambio de nivel. |
| Ciclo de vida | Bloqueo de pantalla, otra aplicación, vuelta al primer plano, llamada, Bluetooth y pérdida de la salida de audio. |
| Reconocimiento | Arranque en frío sin red, permisos, idioma local ausente, cancelación, silencio, duración máxima y varias tomas seguidas. |
| Persistencia | Actualización sin pérdida de progreso, cierre inesperado, poco espacio y recuperación de estado corrupto. |
| Diseño | iPhone con la versión mínima admitida y otro reciente; iPad si se ofrece, teclado, orientación, VoiceOver y texto ampliado. |
| Privacidad | Ausencia de tráfico de grabaciones y eliminación de archivos temporales incluso tras una interrupción. |

- [ ] Añadir compilación y pruebas de simulador en un entorno macOS. Separarlas de las pruebas manuales en dispositivos físicos: el simulador no confirma por sí solo micrófono ni audio bloqueado.
- [ ] Documentar identificador de aplicación, firma, versiones compatibles, tamaño medido y proceso de actualización. Conservar claves y certificados fuera de Git.
- [ ] Elegir la distribución con la cuenta de Apple del propietario. La cuenta gratuita sirve para pruebas de desarrollo con aprovisionamiento de duración limitada; no ofrece una instalación permanente equivalente a descargar un APK. Consultar las [modalidades de cuenta de Apple](https://developer.apple.com/help/account/basics/about-your-developer-account).
- [ ] Para pruebas mediante TestFlight o publicación en App Store, preparar la membresía y los requisitos correspondientes; [Apple incluye estas vías en su programa de desarrolladores](https://developer.apple.com/programs/whats-included/). No se contratará una membresía como parte de este plan.
- [ ] Publicar en GitHub el código y las instrucciones. Un archivo IPA, por sí solo, no permite instalar libremente la aplicación en cualquier iPhone: la entrega debe acompañarse de una vía válida de firma y distribución.

**Finalización:** instalación por la vía elegida, actualizaciones que conservan el progreso y todas las funciones verificadas en los dispositivos anunciados. La práctica oral local y el audio bloqueado deben estar resueltos antes de declarar completa la versión de iOS.
