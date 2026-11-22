# Planes para Android e iOS

**Estado actual (22 de noviembre de 2026):** Android está implementado en `android/`; la primera entrega es 0.1.0 y queda pendiente la validación en un teléfono físico. Consulta [la documentación de Android](../../android/README.md) para conocer la arquitectura, la compatibilidad y las pruebas actuales. iOS sigue siendo una propuesta.

El contenido siguiente conserva el plan original del 17 de noviembre; sus decisiones y casillas no representan el estado de la implementación Android. Se ha elegido WebView con Chaquopy y un servicio de audio nativo, compartiendo también la biblioteca Python, en lugar de Capacitor.

**Fecha:** 17 de noviembre de 2026.

**Base revisada:** commit `9b59064`, con las versiones actuales de Linux y Windows.

El objetivo es llevar Un ratito al móvil conservando su contenido, su aspecto y su funcionamiento local. Se compartirá la interfaz existente y se adaptarán las funciones que dependen del sistema operativo. No hace falta empezar desde cero.

- [Plan de Android](android.md): aplicación instalable mediante APK, audio en segundo plano y reconocimiento local.
- [Plan de iOS](ios.md): aplicación para iPhone, adaptación a iPad y comprobaciones previas de audio y reconocimiento sin conexión.

## Qué debe conservarse

- Las **1.100 frases** actuales, incluidos los originales y los 300 ejemplos de C1 y 300 de C2, con sus identificadores y niveles A1–C2.
- Las cinco frases diarias, la biblioteca paginada, los filtros, las favoritas, las marcas de aprendizaje y los ejercicios actuales.
- El diccionario en español al seleccionar una palabra, la fonética, las explicaciones, los contextos y las alternativas.
- El inglés oculto inicialmente y al abrir otra frase; solo se muestra cuando la persona lo solicita.
- Los **2.200 audios** naturales y lentos ya incluidos, con la misma voz de España. No es necesario incorporar Piper ni descargar su modelo para reproducirlos.
- Solo audio: tres reproducciones por frase, cinco frases por ciclo y repetición continua, con controles y ajustes guardados.
- La vista compacta como opción predeterminada, la vista ampliada y la identidad visual actual.
- La práctica oral local, sin enviar grabaciones a un servidor y sin presentar la comparación de palabras como una evaluación del acento.

## Arquitectura propuesta

Usar **Capacitor** para empaquetar la interfaz HTML, CSS y JavaScript, con adaptaciones nativas en Kotlin y Swift. Capacitor permite conectar esa interfaz con las funciones de [Android](https://capacitorjs.com/docs/android) y [iOS](https://capacitorjs.com/docs/ios). No se propone cambiar a otro framework de interfaz.

| Parte actual | Tratamiento previsto |
| --- | --- |
| `web/`, `web/core.js` y catálogo | Compartir la interfaz, los ejercicios, los filtros y las reglas de selección. |
| `web/dictionary/` y sus componentes | Empaquetar los datos locales y adaptar la selección táctil y la posición de la tarjeta. |
| `web/audio/` | Reutilizar las grabaciones; convertir el formato durante la compilación solo si la plataforma lo necesita. |
| `web/audio-loop.js` | Mantener el reproductor de escritorio/navegador; reproducir su comportamiento mediante un motor nativo en móviles. |
| `web/desktop.js`, `app.py`, `app_windows.py` | Conservar los contenedores de escritorio y añadir un adaptador móvil independiente. |
| `storage.py` | Mantener el contrato del estado y adaptar las operaciones de archivo al almacenamiento privado móvil. |
| `recording.py`, `recording_windows.py`, `pronunciation.py` | Adaptar captura y reconocimiento; conservar la comparación de palabras mediante casos de prueba compartidos. |

Los contenedores Python de escritorio no se ejecutarán dentro de Capacitor. La reutilización principal corresponde a la interfaz, el contenido, los audios y las reglas de aprendizaje.

Estructura orientativa, que se creará durante la implementación:

```text
web/                      # Interfaz y recursos comunes, fuente única
mobile/
  package.json            # Capacitor y herramientas con versiones fijadas
  package-lock.json
  capacitor.config.ts
  scripts/                # Preparación y comprobación de recursos
  android/                # Proyecto nativo Android
  ios/                    # Proyecto nativo iOS
build/mobile-web/         # Copia generada para empaquetar; fuera de Git
```

Los proyectos nativos y sus adaptaciones se versionarán. Los recursos se copiarán desde `web/` automáticamente, sin mantener otro catálogo a mano. Los resultados de compilación, modelos descargados y credenciales de firma quedarán fuera de Git.

## Fase común 1: separar las capacidades de cada plataforma

- [ ] Introducir un adaptador, por ejemplo `web/platform.js`, con inicio, capacidades, lectura/guardado del progreso, audio y grabación.
- [ ] Envolver los puentes actuales de Linux y Windows sin cambiar su comportamiento. Sustituir en la interfaz las decisiones ligadas exclusivamente a `isNative` por capacidades explícitas.
- [ ] Esperar a que el almacenamiento esté listo antes de mostrar el progreso. Un error del puente nativo no debe abrir silenciosamente una sesión vacía en `localStorage` ni sobrescribir datos.
- [ ] Validar argumentos y mensajes; limitar el puente a operaciones concretas. Mantener la política de contenido y cargar los recursos locales, sin servidores de desarrollo ni CDN en la versión publicada.
- [ ] Mostrar acciones propias de cada dispositivo. «Fijar encima» y la posición de la ventana seguirán siendo funciones de escritorio; no se añadirá una ventana flotante móvil en esta primera versión.

**Aceptación:** navegador, Linux y Windows siguen utilizando sus datos, audio, diccionario y micrófono actuales después de introducir el adaptador.

## Fase común 2: progreso y recursos locales

- [ ] Conservar el esquema de estado versión 2: `startDate`, `saved`, `learned`, `level`, `viewMode` y `audioSettings`. Preservar los identificadores; ignorar la geometría de escritorio en móvil.
- [ ] Mantener el inglés oculto al abrir una frase, incluso si un estado antiguo contiene `showEnglish: true`.
- [ ] Guardar mediante sustitución atómica, validar datos y conservar una copia de un archivo corrupto. Un fallo de guardado debe comunicarse sin borrar el progreso anterior.
- [ ] Verificar durante la compilación el catálogo, los enlaces, los audios, los fragmentos del diccionario y las atribuciones. Registrar huellas de los recursos para detectar archivos ausentes o dañados.
- [ ] Medir el tamaño real de descarga e instalación de cada plataforma. Como referencia, los audios actuales ocupan unos 57 MB y el diccionario 36 MB; estas cifras no son una estimación del APK o de la aplicación iOS.
- [ ] Definir la política de copia del sistema: excluir grabaciones y cachés; conservar el progreso local. No introducir sincronización entre dispositivos ni cuentas.

La voz existente es `es_ES-davefx-medium`. El modelo de reconocimiento actual es `vosk-model-small-es-0.42`: su archivo comprimido ocupa **39.817.833 bytes**, según [el manifiesto del repositorio](../../modelos.json). El formato del audio y el motor de reconocimiento móvil se comprobarán por separado.

## Fase común 3: contrato del reproductor

La interfaz compartida enviará órdenes de iniciar, pausar, reanudar, detener, pasar de frase y ajustar la escucha. En móvil, el reproductor nativo será la fuente de verdad mientras la pantalla esté activa o suspendida. La interfaz recuperará su estado al volver, sin iniciar una segunda reproducción.

- [ ] Compartir casos de prueba derivados de `tests/audio-loop.test.cjs`: frase, repetición 1–3, posición 1–5, vuelta, fase de audio/pausa y estado de reproducción.
- [ ] Conservar las pausas por defecto de 2 y 5 segundos; permitir 1–10 segundos entre repeticiones y hasta 30 entre frases, siempre con al menos un segundo adicional.
- [ ] Reutilizar el archivo lento para «Despacio» y el natural para las otras opciones; mantener 1,15× y el tono en «Un poco más rápido». Los cambios de archivo y duración se aplicarán desde la siguiente repetición o pausa.
- [ ] Pausar y reanudar conservando el punto exacto del audio o el tiempo restante del silencio. «Siguiente» reinicia las repeticiones y respeta una sesión pausada.
- [ ] Incluir posición temporal y un identificador de sesión/revisión en los eventos para descartar respuestas antiguas tras detener, cambiar de nivel o cambiar de frase.
- [ ] Pausar Solo audio al escuchar una frase por separado, reproducir una toma o comenzar una grabación; no mezclar reproductores.
- [ ] Conservar la selección por fecha local y nivel. Preparar un manifiesto de rotación a partir de las reglas de `web/core.js`, para que el motor nativo pueda cambiar de día sin depender de JavaScript suspendido. Comprobar paridad en medianoche, cambios de zona horaria y horario de verano.
- [ ] Al cambiar de nivel o día, reiniciar el ciclo con las cinco frases correspondientes y conservar el estado pausado. Abrir la aplicación nunca iniciará sonido por sí solo.

**Aceptación:** el ciclo continúa con la pantalla bloqueada sin depender de temporizadores del WebView; al regresar, frase, repetición y controles coinciden con lo que se oye. Las interrupciones del sistema se resuelven sin voces superpuestas ni reanudaciones inesperadas.

## Fase común 4: práctica oral y experiencia móvil

- [ ] Pedir permiso de micrófono al pulsar «Grabar mi voz», nunca al abrir la aplicación. Mantener el límite de 30 segundos y cancelar al abandonar la frase.
- [ ] Conservar transcripción, comparación de palabras y escucha de la propia toma. Crear casos compartidos para normalización, tildes, ñ, omisiones, repeticiones y resultados vacíos antes de adaptar la lógica Python.
- [ ] Procesar fuera del hilo de interfaz. Eliminar archivos temporales al terminar o cancelar y restos de una sesión interrumpida al siguiente inicio; borrar la copia de reproducción en memoria al salir del panel.
- [ ] Diferenciar permiso denegado, entrada vacía, interrupción y reconocimiento no disponible, con mensajes breves y acciones útiles. No recomendar reinstalar para cualquier fallo.
- [ ] Ajustar áreas seguras, teclado, orientación, tamaños de letra y lectores de pantalla. Mantener una columna en teléfonos y aprovechar tabletas sin perder la opción compacta.
- [ ] Verificar selección táctil del diccionario, cierre de paneles, foco y controles suficientemente grandes. Respetar la reducción de movimiento del sistema.

## Orden de ejecución y entregables

| Etapa | Resultado comprobable |
| --- | --- |
| 1. Base común | Adaptador y recursos preparados; pruebas existentes de escritorio siguen pasando. |
| 2. Viabilidad nativa | Prototipos de audio en segundo plano y reconocimiento local; comprobar pronto las limitaciones de iOS. |
| 3. Android | APK de prueba, validación en un teléfono real y versión firmada instalable. |
| 4. iOS | Motor oral elegido y validado, pruebas en iPhone y distribución mediante la vía acordada. |
| 5. Cierre | Instrucciones, tamaños medidos, licencias, limitaciones conocidas y resultados de pruebas de cada versión. |

Android puede avanzar aunque la prueba de reconocimiento de iOS siga pendiente. Ninguna versión se considerará terminada únicamente porque la interfaz abra en un simulador.

## Condiciones para dar por terminada cada versión

- [ ] Todo el contenido y las funciones de aprendizaje existentes están accesibles sin conexión tras la instalación y preparación documentadas.
- [ ] La reproducción en segundo plano, el micrófono y las interrupciones se han probado en dispositivos físicos compatibles.
- [ ] Favoritas, aprendidas, nivel, fecha de inicio y ajustes sobreviven al cierre y a una actualización.
- [ ] Las pruebas de `tests/*.test.cjs` y `tests/test_*.py` siguen pasando en sus entornos correspondientes; las pruebas nativas cubren los nuevos puentes y ciclos de vida.
- [ ] No hay tráfico de grabaciones ni consultas del diccionario a servicios externos. Se ha comprobado con modo avión y observación del tráfico.
- [ ] Los paquetes incluyen sus licencias y atribuciones, con firma y versiones identificables. El repositorio contiene código e instrucciones, sin claves ni datos personales.

Antes de implementar se anotarán los modelos y versiones de los dispositivos de prueba, la disponibilidad de un Mac para iOS y la titularidad de las claves/cuentas de distribución. Las versiones de herramientas y los requisitos de tienda se comprobarán de nuevo en ese momento.

Quedan fuera de esta primera entrega los widgets, las ventanas superpuestas, las cuentas, la sincronización y nuevas frases. Una futura importación/exportación manual del progreso puede añadirse sin cambiar el esquema actual; hoy no existe una interfaz móvil para hacerlo.
