# Un ratito

Una nota de escritorio para aprender el español cotidiano de España. El aprendizaje principal funciona **sin internet, sin cuentas y sin enviar grabaciones fuera del ordenador**. La ayuda opcional de Anthropic requiere conexión y una clave propia; solo se utiliza cuando la solicitas.

## Android

[Descargar el APK de Android 0.3.1](https://github.com/joeworld/un-ratito/releases/tag/android-v0.3.1) · aproximadamente **255 MB**, con la voz sin conexión incluida.

Para móviles y tabletas ARM de 64 bits con Android 8 o posterior, incluido Android 17. Añade una segunda voz de España y ambientes descargables, con volúmenes independientes, temporizador y reproducción conjunta con la pantalla bloqueada. Conserva las carpetas en Guardadas, las frases, el diccionario, las notas y la biblioteca del escritorio. Instala el APK sobre la versión anterior, sin desinstalarla, para conservar tus datos. Consulta [compatibilidad, construcción y pruebas](android/README.md). Los datos del móvil todavía no se sincronizan con el ordenador.

## Instalar en Windows

La versión 0.8.0 añade una **segunda voz de España y sonidos de fondo descargables**, con volúmenes independientes y temporizador. Davefx sigue siendo la voz predeterminada. Se conservan las carpetas de Guardadas, las notas y todas las funciones anteriores.

Descarga **Un-ratito-0.8.0-Windows-x64-Setup.exe** desde [la versión 0.8.0](https://github.com/joeworld/un-ratito/releases/tag/v0.8.0). Abre el instalador y después **Un ratito** desde el menú Inicio o el acceso directo del escritorio. Puedes instalarla sobre tu versión anterior; se conservan tus frases, notas, documentos y preferencias. El repositorio es privado: inicia sesión en GitHub con una cuenta que tenga acceso para descargarla.

- **Windows 10 1809 o posterior / Windows 11, 64 bits, Intel o AMD.** No se ofrece una compilación ARM64 nativa.
- Incluye Python, las 1.100 frases, el diccionario, los 2.200 audios de frases, las tres historias con sus audios y los modelos Vosk y Piper. No necesitas instalar herramientas de desarrollo ni descargar modelos por separado.
- Utiliza **Microsoft WebView2**. Si falta, el instalador lo añade desde Microsoft y necesita internet para ese paso. Después, el aprendizaje y el reconocimiento de voz funcionan sin conexión. WebView2 puede actualizarse por su cuenta como componente de Windows.
- Instala solo para tu usuario en `%LOCALAPPDATA%\Programs\UnRatito`. Puedes desinstalarlo desde Configuración → Aplicaciones; tu progreso se conserva.
- El instalador todavía no está firmado con un certificado de editor. Windows puede mostrar un aviso de editor desconocido. Descárgalo únicamente desde las versiones de este repositorio; `SHA256SUMS.txt` contiene su huella de integridad.

Pulsa **Fijar encima** para mantener la nota sobre otras ventanas. El tamaño se conserva; en Windows la nota se abre centrada para que siga visible si cambias de monitor. Para practicar con micrófono, permite el acceso de las aplicaciones de escritorio en **Configuración → Privacidad (y seguridad) → Micrófono** y elige la entrada predeterminada en Sonido.

### Llevar tu progreso al otro ordenador

Cierra Un ratito en ambos equipos. Copia `estado.json` desde `~/.local/share/un-ratito/estado.json` en Linux a `%LOCALAPPDATA%\un-ratito\estado.json` en Windows; puedes pegar la ruta de la carpeta en la barra del Explorador. Si ya existe un archivo en destino, guarda antes una copia. Al abrir la aplicación conservarás el nivel, las favoritas y las frases aprendidas. Los ordenadores guardan progresos independientes; no hay sincronización automática.

## Instalación en Linux desde GitHub

Aplicación de escritorio con **GTK 3 y WebKitGTK 4.1**, probada en Ubuntu con Python 3.12. El repositorio incluye las frases, la fonética, los audios ya generados y el diccionario; no incluye el entorno Python, los modelos, el progreso personal ni grabaciones. macOS aún no tiene contenedor nativo preparado.

En Ubuntu/Debian con esos paquetes disponibles:

```sh
git clone https://github.com/joeworld/un-ratito.git
cd un-ratito
sudo apt install python3 python3-venv python3-gi gir1.2-gtk-3.0 gir1.2-webkit2-4.1 gir1.2-gstreamer-1.0 gstreamer1.0-plugins-base gstreamer1.0-plugins-good gstreamer1.0-pulseaudio
./abrir.sh
```

Así puedes leer, consultar el diccionario, escuchar los audios y practicar por escrito. Para crear los accesos del menú y del escritorio:

```sh
python3 instalar.py
```

Para activar también el micrófono y su análisis local, instala Vosk y descarga su modelo una vez (unos 40 MB). Los comandos siguientes requieren `curl` y `unzip`:

```sh
python3 -m venv --system-site-packages .venv
.venv/bin/python -m pip install vosk==0.3.45
mkdir -p models
curl --fail --location https://alphacephei.com/vosk/models/vosk-model-small-es-0.42.zip --output models/vosk-es.zip
printf '%s  %s\n' 09b239888f633ef2f0b4e09736e3d9936acfd810bc65d53fad45261762c6511f models/vosk-es.zip | sha256sum --check
# Continúa solo si la comprobación anterior indica OK.
unzip models/vosk-es.zip -d models
./abrir.sh
```

Después puedes borrar el ZIP descargado. Las descargas iniciales requieren internet; el aprendizaje, los audios, el diccionario y el análisis de voz funcionan localmente. El modelo de Piper no es necesario para escuchar los audios incluidos: para regenerarlos y para leer los documentos que importes.

Para probar la interfaz en un navegador, abre `web/index.html` o sirve la carpeta `web` con un servidor local. El progreso de esa vista es independiente y el micrófono corresponde al contenedor de escritorio.

## Abrir

Haz doble clic en **Un ratito.desktop** o ejecuta `./abrir.sh` desde esta carpeta. El lanzador utiliza el entorno Python local con reconocimiento de voz. El instalador `python3 instalar.py` añade accesos al menú de aplicaciones y al escritorio; no activa el inicio automático.

La chincheta de la barra superior mantiene la nota sobre las demás ventanas. Arrastra la barra para moverla. La posición, el tamaño, el nivel, tus frases guardadas y las que ya entiendes se conservan al cerrar.

## Aprender

- **Hoy:** de 1 a 30 expresiones diarias del nivel elegido (5 por defecto). «Todos» mezcla la colección. Pulsa una para explorarla.
- **Solo audio:** la selección de hoy, con repeticiones, pausas y bucle configurables.
- **Biblioteca:** 1100 frases, búsqueda en español e inglés, filtro por nivel y tema y páginas de 20.
- **Practicar:** inventa una respuesta a una situación y compárala con un modelo; o escucha una frase sin verla, escríbela y compruébala.
- **Guardadas:** tus favoritas organizadas en carpetas, con escucha individual o por carpeta. «Ya la entiendo» es una marca personal reversible.

Cada frase tiene tres apartados: **Entender**, con explicación sencilla, significado en inglés y conversación; **Pronunciar**, con fonética y práctica oral; y **Usarla**, con estructura, matiz y, cuando procede, una alternativa. El inglés está **oculto por defecto**: pulsa «Ver significado en inglés» únicamente cuando lo necesites. Puedes ocultarlo de nuevo; al abrir otra frase vuelve a estar oculto, aunque antes hubieras activado la antigua preferencia global.

La selección se mantiene durante el día según la fecha local y cambia al día siguiente, aunque la ventana siga abierta. Cada nivel recorre su colección antes de volver al principio. La cantidad elegida determina cuánto avanza cada día. Al aumentar la cantidad se conservan las frases que ya tenías hoy y se añaden las siguientes; reducirla conserva las primeras. Cambiar de nivel no elimina el progreso.

## Ajustes

Abre **Ajustes** desde el botón de la cabecera de cualquier sección. Los cambios se guardan automáticamente, sin conexión, y se conservan al cerrar la aplicación.

- **Tu día a día:** entre 1 y 30 frases, y nivel A1–C2 o todos los niveles.
- **Tu espacio:** vista compacta o ampliada, y texto de estudio habitual o más grande. Afecta a frases, lecturas y explicaciones.
- **Escucha de frases:** velocidad, 1–5 escuchas por frase, pausa entre repeticiones (1–10 s), pausa entre frases (hasta 30 s y siempre más larga) y repetición del ciclo. Los controles de Solo audio comparten estas preferencias. Shadowing conserva sus ajustes independientes.
- **Ayuda y privacidad:** acceso a la ayuda opcional y a la información de la aplicación. Las traducciones siguen apareciendo solo al pedirlas.

Las instalaciones anteriores conservan su progreso, nivel, vista y ajustes de audio. Siguen mostrando cinco frases, tres escuchas y un ciclo continuo hasta que elijas otra cosa. El navegador y la aplicación de escritorio mantienen sus preferencias por separado.

## Solo audio

Pulsa **Solo audio** desde Hoy o la navegación para escuchar la selección del día y nivel elegido. Por defecto, cada frase suena **tres veces** y el ciclo vuelve a empezar. En **Ajustes → Escucha de frases** puedes elegir de una a cinco escuchas, la velocidad, las pausas y si quieres detenerte al completar la selección.

Desde **Guardadas → Escuchar guardadas** puedes reproducir todas tus frases favoritas, sin el límite diario ni los filtros de nivel, búsqueda o tema. Se utiliza el mismo reproductor de Hoy y sus ajustes de velocidad, pausas, repeticiones y ciclo continuo. El minirreproductor permite seguir escuchándolas mientras recorres otras secciones.

En **Guardadas → Nueva carpeta**, crea espacios como «Para el trabajo» o «Conversaciones». Al pulsar **Guardar**, podrás elegir una carpeta o **Sin carpeta**; si todavía no tienes carpetas, se guarda directamente. Usa **Mover** junto a una frase para cambiarla de lugar. Las carpetas admiten tanto las frases originales como las variantes creadas con IA. Puedes renombrarlas o eliminarlas: eliminar una carpeta conserva sus frases en **Sin carpeta**.

Selecciona una carpeta y pulsa **Escuchar carpeta** para recorrer solo sus frases con el reproductor habitual. El botón **Solo audio** de cada frase inicia una escucha individual con el texto oculto. **Mostrar texto / Ocultar texto** permite cambiarlo durante la reproducción; esta preferencia se recuerda. Las carpetas se conservan sin conexión y, en la versión web, se sincronizan entre tus dispositivos.


Pulsa una frase de la lista para seleccionarla y volver a su primera repetición. Si el audio está sonando, continúa desde esa frase; si está pausado o detenido, queda en pausa. **Entender esta frase** abre la explicación de la seleccionada. También puedes recorrer la lista con Tab y elegir con Enter o espacio.

**Pausar/Reanudar** conserva el punto de la frase o de la pausa. **Siguiente** pasa a otra frase y reinicia sus repeticiones; si habías pausado, sigue en pausa. **Detener** termina la sesión. La pantalla indica frase, repetición y vuelta; un reproductor pequeño permite controlar la escucha al consultar otras secciones.

En **Ajustar la escucha** puedes elegir **Despacio**, **Natural** o **Un poco más rápido (1,15×)**, una pausa de 1–10 segundos entre repeticiones y otra de hasta 30 segundos entre frases, siempre más larga. Por defecto son 2 y 5 segundos. Se reutilizan los audios ya incluidos: Despacio usa la grabación lenta existente. La selección del archivo lento y la duración de las pausas se aplican a partir de la siguiente repetición o pausa. Los ajustes se guardan, pero abrir la aplicación nunca inicia sonido por sorpresa.

Cambiar de nivel o de día actualiza la selección diaria y comienza un ciclo nuevo, conservando si habías pausado. Escuchar una frase por separado, reproducir tu grabación o abrir el micrófono pone Solo audio en pausa para que no se mezclen sonidos. Puedes reanudarlo después.

La reproducción continúa al cambiar de sección, pestaña o aplicación, o al minimizar la ventana. Las pausas usan segmentos de audio silencioso y el evento `ended`, sin temporizadores encadenados; se aprovechan los controles multimedia del sistema mediante Media Session cuando están disponibles. Mantén la aplicación abierta y el ordenador despierto. La suspensión del dispositivo, el cierre de la pestaña y las restricciones de batería de algunos móviles pueden interrumpirla; no se promete reproducción en esas condiciones. Véanse [los controles multimedia del navegador](https://developer.mozilla.org/en-US/docs/Web/API/Media_Session_API) y [las restricciones de temporizadores en segundo plano de Chromium](https://developer.chrome.com/blog/timer-throttling-in-chrome-88).

## Voces y sonidos de fondo

En **Ajustes → La voz que te acompaña**, Davefx sigue siendo la voz predeterminada. Puedes escuchar una muestra de **Carlfm**, una segunda voz de español de España, y descargarla cuando quieras (**28,1 MB**). Es una voz más compacta, con menos detalle que la habitual. [Ficha y procedencia de Carlfm](https://huggingface.co/rhasspy/piper-voices/blob/main/es/es_ES/carlfm/x_low/MODEL_CARD).

En **Escuchar con calma**, descarga lluvia, llovizna, tormenta suave o granizo suave (**1,8 MB por sonido**). Son bucles ambientales originales, creados para repetirse sin voces ni cambios bruscos. Se alojan en OpsBrain y quedan disponibles sin conexión tras descargarlos. Puedes elegir el fondo, ajustar su volumen y el de las frases por separado, y apagar ambos tras 15, 30, 60, 90 o 120 minutos. «Sin temporizador» conserva el ciclo configurado en Solo audio. Al activar un ambiente por primera vez, la voz se ajusta al 65 % y el fondo al 45 %; puedes cambiarlos.

La mezcla utiliza el reproductor existente de Hoy, Guardadas, carpetas, notas y lecturas. Pausar o detener afecta a ambos sonidos. El temporizador cuenta desde una nueva lista o desde que cambias su duración; cambiar de pantalla no lo reinicia. En Android, ambos sonidos pertenecen al servicio nativo y siguen activos al bloquear la pantalla. La reproducción web en segundo plano depende de Safari o del navegador y del ahorro de batería.

La voz y los ambientes opcionales no se incluyen en el APK ni en los instaladores de escritorio. En las aplicaciones nativas, la voz descargada se ejecuta localmente. En la web, la voz se prepara en el servidor: sin conexión puedes repetir los audios ya escuchados y guardados en la caché del navegador. Los ambientes web se descargan por dispositivo. Eliminar una descarga no afecta a tus frases ni documentos.

Las descargas tienen tamaño acotado y se verifican con SHA-256 antes de instalarse. Solo los archivos públicos enumerados en `listening-assets.json` se sirven sin sesión bajo `/ur/resources/`; la biblioteca y las API conservan su protección. Las licencias están en `third_party/carlfm/` y el generador de ambientes en `tools/create_ambiences.py`.

## Vista compacta y ampliada

**Ampliar**, en la parte superior de cada pantalla, aprovecha el espacio de un ordenador o tableta: biblioteca en columnas, explicación más ancha, escucha y lista de frases en paralelo, y navegación lateral en monitores grandes. **Compacta** recupera la nota centrada. En pantallas pequeñas, ambas opciones se adaptan a una columna sin desbordar el contenido. La elección se conserva al volver a abrir la aplicación, también en Linux y Windows.

## Diccionario en español

Selecciona una palabra con doble clic o arrastrando sobre el texto de una frase, explicación o conversación. Aparece una tarjeta junto a ella con sus definiciones **en español**, categoría gramatical y etiquetas de uso. Pulsa **Aa** para buscar una palabra o una expresión sin seleccionarla. Escape, la cruz o un clic fuera de la tarjeta cierran solo el diccionario y te devuelven a la frase.

Reconoce plurales, femeninos y conjugaciones; por ejemplo, «viviendas» lleva a «vivienda» y «fuimos» permite elegir «ir» o «ser». Una palabra puede tener varios sentidos: la tarjeta muestra tres inicialmente, permite desplegar los demás y no pretende adivinar el sentido exacto de la frase. Conserva las tildes y la ñ; si no encuentra una forma exacta, puede ofrecer una coincidencia aproximada por tildes, indicada como tal. Para verbos con pronombres unidos, como «decírmelo», propone raíces verbales comprobadas en el diccionario y marca la propuesta como posible. Si no encuentra una palabra, lo indica sin inventar una definición.

Datos de los autores de [Wikcionario en español](https://es.wiktionary.org/), extraídos por [Kaikki](https://kaikki.org/eswiktionary/rawdata.html), edición del 1 de noviembre de 2026. Hay unas **133.000 entradas con definiciones, 690.000 palabras y formas consultables y 201.000 acepciones**. La copia local ocupa **36 MB**; no necesita otro modelo de inteligencia artificial. Se carga por fragmentos al consultar, sin conexiones ni descargas durante el uso. Incluye 16 definiciones complementarias originales de Un ratito para cubrir lagunas en palabras de las frases de la aplicación.

Las acepciones generales y de España se anteponen a las regionales o antiguas cuando la fuente las identifica. No todas las definiciones son sencillas ni exclusivas de España; se muestran sus etiquetas, y pueden contener errores o lagunas de la fuente. No es el diccionario de la RAE.

Los datos adaptados y los complementos se ofrecen bajo [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). La tarjeta muestra atribución por entrada; `web/dictionary/LICENSE.txt` conserva la licencia completa y la procedencia. `web/dictionary/manifest.json` registra fechas, cantidades y SHA-256 del archivo de origen. No se incluyen traducciones, imágenes, audios ni citas literarias de Wikcionario.

## Colección y niveles

Se conservan **exactamente las 500 frases, explicaciones y conversaciones originales**. Se añaden 300 de C1 y 300 de C2. Los 20 temas incluyen casa, familia, trabajo, barrio, gimnasio, política, salud, ocio y relaciones.

| Nivel | Frases |
| --- | ---: |
| A1 | 111 |
| A2 | 194 |
| B1 | 158 |
| B2 | 37 |
| C1 | 300 |
| C2 | 300 |

Los niveles son orientaciones didácticas sobre estructuras, vocabulario y uso pragmático; no equivalen a una certificación. C2 es el nivel superior del MCER. En C1 y C2 se trabaja también la ironía, la intención implícita, la negociación, el desacuerdo cortés y las diferencias de registro. Una frase puede contener palabras fáciles y requerir comprensión avanzada de sus matices.

Es una selección didáctica propia de expresiones habituales, **no un ranking estadístico de frecuencia**. Las explicaciones y ejemplos son originales; las expresiones no son exclusivas de España. Referencias generales: [Plan curricular del Instituto Cervantes](https://cvc.cervantes.es/ensenanza/biblioteca_ele/plan_curricular/indice.htm) y [descripción del CORPES XXI de la RAE](https://www.rae.es/banco-de-datos/corpes-xxi). No se ha contrastado individualmente toda la colección contra ese corpus. Para C1–C2 se consultaron también las [tácticas pragmáticas](https://cvc.cervantes.es/ensenanza/biblioteca_ele/plan_curricular/niveles/06_tacticas_pragmaticas_inventario_c1-c2.htm) y el [inventario de funciones](https://cvc.cervantes.es/ensenanza/biblioteca_ele/plan_curricular/niveles/05_funciones_inventario_c1-c2.htm) del Instituto Cervantes.

## Pronunciación y micrófono

Cada frase tiene dos audios generados con la voz neuronal **es_ES-davefx-medium de Piper**: ritmo normal y versión lenta. Ambos se almacenan en el ordenador y se pueden repetir. La versión lenta se sintetiza con mayor duración, conservando el tono. Es una voz sintética peninsular, no una grabación de un actor; puede tener alguna entonación imperfecta.

La transcripción fonética se genera con eSpeak NG para español y muestra el acento con ˈ y, cuando procede, ˌ. Es orientativa: no representa todas las variantes regionales ni cada ajuste de la conversación espontánea. El panel incluye una guía de los signos.

En la aplicación de escritorio, **Grabar mi voz** activa el micrófono. **Terminar** inicia el análisis; el límite automático es de 30 segundos. Cambiar de frase o cerrar el panel cancela la captura. Vosk transcribe localmente y compara palabras con el modelo; puedes escuchar tu propia toma. Los posibles errores de reconocimiento no deben interpretarse automáticamente como errores de pronunciación. No se puntúa el acento ni se evalúan con precisión todos los fonemas. La práctica contextual tampoco pretende corregir automáticamente toda la gramática de una respuesta libre.

Las tomas son temporales: se borran del disco al terminar el análisis o al cancelar/cerrar. La reproducción posterior utiliza una copia en memoria que desaparece al cambiar de panel o cerrar. No hay reconocimiento ni síntesis en la nube. En una vista de navegador, se conservan el audio y los ejercicios escritos; el micrófono local pertenece a la ventana de escritorio.

Si no se oye el audio, revisa la salida de sonido del sistema. Si no se abre el micrófono, revisa la entrada predeterminada y los permisos del sistema. El motor de reconocimiento se carga con la primera toma, por lo que ese primer análisis puede tardar un poco más.

## Mis notas: tu banco de repaso

En **Mis notas → Nueva nota**, escribe o pega una expresión, un ejemplo o algo que hayas aprendido fuera de Un ratito. El título y el origen son opcionales. Se admiten hasta 20.000 caracteres por nota y 500 notas activas; la lista tiene búsqueda por título, contenido y origen y páginas de 20 notas.

- **Guardar nota** permite leerla y editarla después. El borrador se guarda mientras escribes y al cambiar de sección; puedes retomarlo al abrir de nuevo la aplicación.
- **Escuchar** utiliza la misma voz local y el mismo reproductor que Hoy y Shadowing. Lee la nota completa por párrafos, sin las repeticiones de las frases diarias. Pulsa cualquier párrafo para escucharlo de nuevo; puedes pausar, reanudar, detener, avanzar y cambiar la velocidad. El minirreproductor permite seguir escuchando al cambiar de sección.
- **Volver a empezar al terminar** repite la nota completa en un ciclo continuo. Puedes activarlo en el lector o en Ajustes; se comparte con Hoy y Guardadas y se recuerda entre sesiones. Desactívalo para escucharla una sola vez.
- Los saltos de línea introducen descansos y puedes escribir marcas como `[pausa 2s]` para indicar un silencio, entre 0,2 y 30 segundos. No se leen esas marcas en voz alta.
- **Mover a la papelera** aparta una nota sin borrarla definitivamente. **Papelera → Recuperar** la devuelve a tu banco.

Crear, editar, buscar y escuchar notas no necesita IA ni internet. Las notas y el audio se guardan en este ordenador. Los archivos están en `shadowing/notes/`, junto a la carpeta de progreso; la papelera está en `shadowing/notes-trash/`. El navegador local y la aplicación comparten las notas, pero conservan borradores separados. Si editas la misma nota en dos ventanas, se detecta el conflicto y puedes conservar tu versión como una nota nueva. Los borradores se guardan después de una breve pausa al escribir; espera a que aparezca «Borrador guardado» antes de cerrar.

### Corregir una nota

En **Nueva nota** o **Editar nota**, pulsa **Corregir con IA**. Si has seleccionado una frase, solo se revisa ese fragmento; si no, se revisa la nota entera (hasta 6.000 caracteres por consulta). Claude propone correcciones de gramática, ortografía y naturalidad en español de España, conservando el sentido, el registro, los párrafos y las pausas.

La propuesta se muestra junto con una explicación breve y el original desplegable. **Usar corrección** la aplica al borrador; **Deshacer corrección** permite recuperar el texto anterior antes de seguir editando. **Guardar nota** conserva el resultado. Si cambias el texto mientras esperas, la propuesta no puede reemplazar esos cambios: vuelve a consultar tu nueva versión.

Esta ayuda es opcional: utiliza la conexión de Anthropic configurada en **Ayuda**, necesita internet y consume saldo. Solo se envía el texto elegido, sin el título, el origen ni otras notas; no se realizan búsquedas en internet. Las propuestas pueden equivocarse: revísalas antes de aplicarlas. Sin conexión, puedes seguir escribiendo, guardando y escuchando como siempre.

## Shadowing: historias y documentos propios

En **Shadowing** encontrarás exactamente tres relatos originales: «El pan de los domingos» (A1), «El paquete del tercero» (A2) y «La bicicleta que volvió» (B1). Incluyen audio natural y lento de la misma voz peninsular que las frases diarias. No se generan ni se añaden historias automáticamente.

Pulsa **Añadir documento** para importar un **PDF con texto seleccionable o un Word `.docx`**, de hasta 100 MB. Los archivos se cargan en bloques de 1 MB, con progreso y cancelación, para no mantener una copia completa en la memoria de la interfaz. El texto y el título se extraen en un proceso separado en el ordenador; no necesitas conexión, cuenta ni clave. Los `.doc` antiguos deben guardarse como `.docx`. Los PDF escaneados necesitan una copia con OCR; no se incorpora reconocimiento de imágenes. Se admiten contraseñas de PDF y se avisa si hay páginas sin texto. El orden de lectura de columnas, cuadros y tablas depende de cómo esté guardado el documento: revísalo antes de practicar.

Elige cómo practicar y pulsa **Reproducir**:

- **Leer y escuchar**: avanza por el texto y resalta la frase actual.
- **Shadowing**: repite cada frase entre una y cinco veces, con un turno de uno a treinta segundos para hablar. También puedes repetir a la vez que la voz.
- **Solo audio**: escucha por párrafos con prosodia continua, sin las pausas de práctica entre frases. Puedes ajustar aparte la pausa entre párrafos (cero por defecto). La aplicación prepara el siguiente bloque mientras escuchas el actual y conserva el punto de lectura; activa «Volver a empezar al terminar» si quieres un ciclo continuo.

Shadowing conserva el audio de cada frase; Solo audio utiliza la misma voz Piper con el contexto del párrafo en una sola síntesis. Los tres modos comparten el reproductor existente: pausa, reanudar, detener, siguiente, repetir, velocidad y controles multimedia. La reproducción en segundo plano necesita que la aplicación permanezca abierta y el ordenador esté despierto. El punto de lectura y las preferencias se guardan automáticamente. **Eliminar** retira el texto importado, su progreso y su audio de la biblioteca; no modifica el archivo original del ordenador.

Para importar y escuchar documentos en Linux, instala las dependencias de `requirements-voz.txt` en `.venv` y prepara `models/davefx/voice.onnx` como se explica en «Desarrollo y regeneración». La voz se usa localmente para el texto nuevo; las historias incluidas tienen audio ya preparado. No se descargan modelos al reproducir.

También puedes usar la vista completa en un navegador:

```sh
python3 serve.py --port 8765
```

Abre `http://127.0.0.1:8765/`. El servidor solo escucha en este ordenador y comparte la biblioteca de documentos con la ventana nativa. El progreso de las 1.100 frases del navegador sigue siendo independiente. Abrir directamente `web/index.html` permite escuchar las historias incluidas, pero no importar documentos ni usar la ayuda conectada.

**Editar el texto y las pausas.** Abre un documento importado y pulsa «Editar texto y pausas». Puedes corregir el título, separar un glosario en líneas o colocar el cursor entre dos palabras y pulsar «Insertar pausa». Una nueva línea añade 0,6 segundos; una línea en blanco, un segundo. Las marcas como `[pausa 1,5s]` permiten de 0,2 a 30 segundos y nunca se leen en voz alta. Por ejemplo:

```text
Echar humo [pausa 0,5s] tener muchísima actividad en poco tiempo.
Servirse un café [pausa 0,5s] poner café en la taza para beberlo.
```

«Escuchar este tramo» reproduce una prueba sin cambiar la lectura guardada; si seleccionas texto, prueba solo esa selección. «Guardar cambios» actualiza el documento y su audio. Las lecturas largas se editan por tramos de hasta 40 frases; puedes cambiar de tramo antes de guardar. El marcador se ajusta si cambia el número de frases y vuelve al inicio del tramo si lo has editado. Las pausas indicadas prevalecen en lectura y Solo audio; en Shadowing se deja al menos el tiempo configurado para repetir. Todo funciona sin conexión. El texto importado queda conservado como copia en el documento local (`importedText`).

**Sugerir pausas.** El botón del editor pide a Claude descansos naturales para el tramo actual (hasta 20.000 caracteres y 3.000 palabras). Solo se envía ese tramo, al pulsar el botón; necesita conexión, tu clave y saldo de Anthropic. La respuesta contiene posiciones y duraciones, nunca texto de reemplazo: la aplicación inserta las marcas localmente, sin cambiar las palabras ni tus pausas existentes. Puedes escuchar, retocar o deshacer la sugerencia antes de guardar. Si no hay conexión o falla la consulta, el texto permanece igual y el editor manual sigue disponible.

**Diccionario y favoritos.** En «Diccionario» puedes buscar palabras y expresiones y guardarlas en «Mis palabras». El mismo botón aparece al seleccionar una palabra durante la lectura. Se guardan hasta 2.000 palabras, junto al resto de tu progreso; las frases guardadas siguen teniendo su propia sección.

**Ayuda para aprender.** La pestaña «Ayuda» reúne las consultas opcionales a Claude, con puntos de partida para expresiones, conversaciones y revisión de textos. Reutiliza tu conexión con Anthropic; solo envía la pregunta al pulsar «Consultar». El buscador de fuentes es opcional. El diccionario, las palabras favoritas, la edición y el audio local no necesitan esta conexión.

La biblioteca está en `shadowing/`, junto a `estado.json`: `documents/` contiene el texto extraído, `state.json` los marcadores y ajustes, y `audio/` una caché de hasta 250 MB que se regenera localmente cuando hace falta. Para trasladarla a otro ordenador, cierra la aplicación y el servidor y copia esa carpeta; el PDF o Word original no se guarda dentro de ella. Los documentos de 60–300 páginas pueden practicarse con paginación de 80 frases y audio preparado conforme avanzas. El tiempo depende del contenido, no solo del tamaño: una página con columnas o muchas fuentes puede costar más que varias páginas de texto sencillo. La extracción tiene un límite de tres minutos; si lo supera, se pide dividir el archivo y se conserva el original. Límites por documento: 1.000 páginas PDF, 2.000.000 de caracteres y 20.000 frases; hasta 100 documentos personales.

## Ayuda opcional para estudiar

**Ayuda para estudiar** en Shadowing y **Tengo una duda sobre esta frase** en las fichas permiten hacer consultas breves en español. Desde el lector también puedes preguntar sobre la frase actual. Solo se envían la pregunta y el fragmento que puedes consultar en el panel. Si marcas **Consultar fuentes en internet**, se habilitan hasta dos búsquedas por consulta en fuentes de la RAE y el Instituto Cervantes. Las respuestas separan la explicación, los ejemplos y los matices con párrafos, subtítulos y listas. Al responder, la pregunta se recoge y se puede volver a editar. Las citas abren la sección «Fuentes consultadas» con sus enlaces; no se copian artículos enteros a la biblioteca.

En **Organizar esta lectura → Organizar con ayuda**, se envía el texto extraído del documento a Anthropic para identificar el título, estimar un nivel A1–C2 y proponer párrafos. Se mantienen todas las palabras, su orden y el punto de lectura. Puedes **Restaurar organización original**. El nivel es orientativo. Esta opción admite hasta 60.000 caracteres y 600 frases por consulta; los documentos mayores se pueden leer y escuchar localmente sin ese límite adicional.

Introduce tu clave en el panel de ayuda. **Guardar de forma segura en este ordenador** utiliza exclusivamente el almacén seguro del sistema (Secret Service en Linux, Administrador de credenciales en Windows). Si no está disponible, desmarca esa opción para usar la clave solo en la sesión. Nunca se incluye en el código, `localStorage`, documentos, registros ni exportaciones. La clave de un ordenador no se transfiere con la biblioteca. Puedes retirarla desde el mismo panel.

Las consultas consumen saldo de tu cuenta de Anthropic. No hay consultas al abrir la aplicación, programación de tareas ni reintentos de pago automáticos. La importación local, el diccionario, las frases, los ejercicios, la voz y la biblioteca guardada siguen funcionando si no hay conexión o si falla la ayuda. Las grabaciones del micrófono no se envían a Anthropic. Las respuestas pueden contener errores: contrasta los matices con las fuentes.

La integración utiliza [Messages](https://platform.claude.com/docs/en/api/messages), [salidas estructuradas](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) para organizar y [búsqueda web](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) solo bajo petición. El modelo y los prompts están en `study_assistant.py`; los documentos y páginas se tratan como datos, nunca como instrucciones ejecutables.

## Datos, tamaño y privacidad

En Linux, la ventana usa Python 3, GTK 3, WebKitGTK 4.1 y GStreamer. En Windows, usa Python 3.12, pywebview, Microsoft WebView2 y PortAudio (sounddevice). Ambos reutilizan la misma interfaz y contenido, sin mantener un servidor ni abrir puertos. La interfaz carga recursos locales y el navegador solo puede consultar su servidor local. Las peticiones opcionales a Anthropic se realizan desde Python; nunca desde el JavaScript de la interfaz.

El modelo de voz ocupa aproximadamente **63 MB**, y la descarga del modelo de reconocimiento, **39 MB** (unos 60 MB descomprimido). Las bibliotecas Python y los 2200 audios ocupan espacio adicional. La instalación completa preparada en este ordenador ocupa aproximadamente 425 MB (sin contar las copias de seguridad ni las dependencias del sistema), incluidos los 36 MB del diccionario, los modelos, las bibliotecas y 57 MB de audios. Los modelos ya están descargados; no se descargan al abrir la aplicación.

En Windows, el progreso está en `%LOCALAPPDATA%\un-ratito\estado.json`. En Linux, está en `~/.local/share/un-ratito/estado.json`, o en `$XDG_DATA_HOME/un-ratito/estado.json` si esa variable está configurada. Se migra conservando los identificadores anteriores. Si el JSON no se puede leer, se conserva una copia `.corrupto-*`. Los errores de guardado se muestran en la interfaz.

En el ordenador original, la carpeta local `respaldos/` conserva copias anteriores del código y del progreso. No se sube a GitHub y la aplicación no la sobrescribe.

La interfaz está separada del contenedor: puedes abrir `web/index.html` en un navegador, con progreso separado en ese navegador. Esta separación permite adaptar la aplicación a una web en el futuro. El código se distribuye en este repositorio; la aplicación se ejecuta localmente. No se ha publicado ningún servicio web.

## Voz, modelos y licencias

El código propio conserva la [licencia MIT del repositorio](LICENSE), de Joseph O. Ojo. Los datos de Wikcionario y los complementos se distribuyen por separado bajo CC BY-SA 4.0, como indica `web/dictionary/LICENSE.txt`. Las licencias de los componentes externos siguen siendo las suyas.


- [Piper](https://github.com/OHF-Voice/piper1-gpl), versión 1.8.0, GPL-3.0; [API Python](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/API_PYTHON.md).
- [Voz davefx y ficha del modelo](https://huggingface.co/rhasspy/piper-voices/blob/main/es/es_ES/davefx/medium/MODEL_CARD), corpus CC0, disponible también en `models/davefx/MODEL_CARD`.
- [Vosk](https://alphacephei.com/vosk/), versión 0.3.45; [modelo pequeño español 0.42](https://alphacephei.com/vosk/models), Apache 2.0.
- eSpeak NG, incluido por Piper para la fonética; las licencias de las bibliotecas se conservan en sus paquetes instalados.

## Planes para Android e iOS

Los [planes de las versiones móviles](docs/plans/README.md) describen cómo reutilizar la interfaz y el contenido, adaptar el audio y el micrófono y distribuir cada aplicación. Son planes de implementación; todavía no hay versiones móviles disponibles.

## Desarrollo y regeneración

- `contenido.txt`: las 500 originales; `tests/originales_v1.json` verifica su conservación.
- `metadatos_originales.json`: nivel, inglés, contexto y matices de las originales.
- `contenido_c1.json`, `contenido_c2.json`: las 600 nuevas.
- `generar_contenido.py`: valida el conjunto y produce `catalogo.json` y `web/data.js`, con fonética y rutas de audio.
- `generar_audio.py`: genera las dos velocidades; el manifiesto evita regenerar audios cuyo texto, modelo y velocidad no han cambiado.
- `app.py`, `storage.py`: ventana y persistencia; `recording.py`, `pronunciation.py`: captura y análisis local.
- `shadowing.py`, `web/shadowing.js`: importación, biblioteca privada, marcadores y lectura.
- `study_assistant.py`, `web/study-help.js`: ayuda opcional, clave segura y fuentes.
- `historias.json`, `tools/prepare_stories.py`: los tres relatos y generación de sus audios con `--audio`.
- `web/audio-loop.js`: reproducción diaria y de documentos, pausas y controles multimedia; pruebas en `tests/audio-loop.test.cjs`.
- `web/`: interfaz compartida sin dependencias de red; `desktop.js` conecta con Windows conservando la política CSP sin `eval`.
- `app_windows.py`, `recording_windows.py`: ventana WebView2, persistencia y captura con PortAudio.
- `packaging/`, `requirements-windows.txt`, `.github/workflows/windows.yml`: ejecutable, instalador y compilación automática para Windows.
- `generar_diccionario.py`: convierte la extracción comprimida de Kaikki en 64 fragmentos locales. `diccionario_complementos.json` contiene las definiciones originales añadidas. `web/dictionary.js` resuelve palabras y formas; `web/dictionary-ui.js` presenta la tarjeta.
- `modelos.json`: procedencia, tamaño, huellas SHA-256 y versiones de los modelos y motores.
- `requirements-voz.txt`: versiones de las bibliotecas principales, instaladas en `.venv` con acceso a los paquetes GTK del sistema.

Para regenerar los audios o la fonética, instala `requirements-voz.txt` en el entorno local y `ffmpeg` en el sistema. Descarga la voz indicada en `modelos.json` como `models/davefx/voice.onnx` y verifica su SHA-256. Copia `third_party/davefx/voice.onnx.json` y `third_party/davefx/MODEL_CARD` a esa misma carpeta. La configuración y la ficha originales están conservadas con el proyecto; el modelo binario se descarga desde su fuente.

Con los modelos y el entorno local ya presentes:

```sh
.venv/bin/python generar_contenido.py
.venv/bin/python generar_audio.py
node --test tests/*.test.cjs
.venv/bin/python -m unittest discover -s tests
```

Las pruebas de grabación usan un tono artificial o un audio local conocido y no abren el micrófono. Una prueba de integración recorre la captura con GStreamer y el modelo real de Vosk usando la región española, incluida la coma decimal. La prueba de reconocimiento se puede hacer con una muestra generada; eso verifica el funcionamiento, no la calidad de pronunciación de una persona.

Para regenerar el diccionario de esta edición, descarga el archivo de origen indicado en su manifiesto, comprueba la huella y ejecuta:

```sh
python3 generar_diccionario.py /ruta/raw-wiktextract-data.jsonl.gz
```

La descarga temporal de origen ronda los 104 MB; no forma parte de la instalación. El generador conserva la atribución de `LICENSE.txt`. Para actualizar con otra edición, revisa sus fechas, procedencia, licencia y pruebas antes de sustituir los datos.


### Compilar el instalador de Windows

La tarea [Windows installer](https://github.com/joeworld/un-ratito/actions/workflows/windows.yml) usa un equipo Windows de GitHub Actions y ejecuta pruebas de la interfaz, persistencia y captura. Verifica el SHA-256 del modelo Vosk y la firma de Microsoft del instalador de WebView2; compila con PyInstaller, crea un instalador con Inno Setup y comprueba el paquete instalado. Una etiqueta `v*` compila, verifica y publica directamente el instalador y su SHA-256 en Releases; solo ese trabajo de publicación utiliza `contents: write`. Las compilaciones de ramas mantienen permisos de lectura y ofrecen una descarga temporal durante 30 días cuando hay espacio disponible en GitHub Actions. La cuota de esas descargas temporales no impide publicar versiones verificadas.

Para compilar en un equipo Windows con Python **3.12 de 64 bits** e [Inno Setup 6](https://jrsoftware.org/isinfo.php):

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements-windows.txt
.venv\Scripts\python tools/prepare_windows.py
.venv\Scripts\python -m PyInstaller --clean --noconfirm packaging/un-ratito.spec
& "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe" /DAppVersion=0.8.0 packaging/windows.iss
```

El instalador queda en `release/`. Se incluye Piper para leer tus notas, documentos y variantes sin conexión, además de los audios ya preparados del catálogo. Las licencias de Python y sus dependencias se conservan en `_internal/third_party/python-packages` dentro de la instalación; se incluyen también la licencia del diccionario y la ficha de la voz. Referencias técnicas: [pywebview](https://pywebview.flowrl.com/), [sounddevice](https://python-sounddevice.readthedocs.io/) y [distribución oficial de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution).


## Familias de frases

Abre una expresión de Hoy, Biblioteca o Guardadas y pulsa **Familia de esta frase**. En **Qué quieres practicar** (o **Ajustes → Familias de frases**) elige de 0 a 5 conjugaciones y de 0 a 5 frases con subjuntivo, con al menos una variante en total. Puedes variar las personas o centrarte en yo, tú, él/ella, nosotros, vosotros o ellos/ellas. Por defecto se proponen dos de cada tipo.

Pulsa **Crear variantes con IA**, escucha cada propuesta y selecciona las que quieras añadir a Guardadas. El subjuntivo aparece en oraciones completas, con su contexto; cada variante indica la persona y el tiempo. Si activas **Guardar todas al generar**, se añaden directamente. Las propuestas son orientativas: revísalas antes de aprenderlas.

**Escuchar guardadas** mezcla tus expresiones originales y sus variantes con los mismos controles, pausas y repeticiones. Abre una variante para consultar su uso, escucharla despacio, quitarla de Guardadas o volver a su expresión original. Las variantes retiradas siguen en su familia y puedes recuperarlas sin otra consulta.

Solo la generación usa Anthropic: envía la expresión, su significado, hasta 40 variantes previas y tus opciones; requiere una clave configurada, conexión y saldo. Escuchar, guardar y recuperar las propuestas funciona sin internet con la voz local existente. Las familias se conservan en `shadowing/families.json`, junto a tus documentos; copia también este archivo si llevas el progreso a otro ordenador. El límite local es de 2.000 variantes. La biblioteca de familias es compartida por las ventanas de este ordenador; las preferencias de navegador y escritorio siguen siendo independientes.

## Versión web privada

Un Ratito también se puede abrir en **https://playground.opsbrain.io/ur/** y añadir a la pantalla de inicio de un iPhone, iPad o Android. Pide la contraseña de acceso la primera vez en cada dispositivo y comparte una biblioteca personal de notas, documentos y frases guardadas. En Ajustes puedes descargar los audios y el diccionario para estudiar sin conexión.

La versión web reutiliza la aplicación existente y se ejecuta en un contenedor independiente. Los detalles de instalación, privacidad, funcionamiento sin conexión y despliegue automático están en [docs/web-deployment.md](docs/web-deployment.md).
