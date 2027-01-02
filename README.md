# Pocket Control BLE · QCT4 Studio Web — v0.3.0

[Editor público](https://pocket-control-studio.dampechidna33.chatgpt.site) · [Documentación técnica](https://qct4-studio.dampechidna33.chatgpt.site)

Proyecto no oficial e independiente, no afiliado a Sonicake. Fuente principal de desarrollo: este repositorio; publicación estática en Sites.
Aplicación estática sin backend, módulos ES nativos, CSS responsive. No JavaFX, Java ni instalaciones. Web Bluetooth requiere HTTPS, gesto de usuario, Chrome compatible y permisos del sistema. Conecta solo AF40 del servicio AE01; consultas y escritura explícita del preset de usuario activo en V02/1.0.9. No admite firmware, reset ni escritura de fábrica. El usuario validó la lectura web desde Chrome Mac el 01/01/2027. La escritura desde Chrome se verifica con preflight, backup local, confirmación, fragmentación y relectura; el primer ensayo físico de la ruta web aún no se ha observado. Los presets/exportaciones no se transmiten al host; el simulador tiene estado exclusivamente en memoria. Web MIDI solicita acceso sin SysEx y muestra eventos de entrada reales. iOS tiene modo offline y simulación aunque no pueda usar Web Bluetooth.
## QA
`npm test`: CRC, tramas reales anonimizadas, ACK, duplicados, corrupción, edición inmutable, exportación, simulación.
Hardware: abrir URL publicada como página de primer nivel desde Chrome Mac, cerrar otras apps BLE, encender QCT4, Conectar, permitir Pocket Control BLE, revisar firmware, 16 presets, activo y cuatro grupos. La conexión web fue validada. Para guardar, seleccionar el preset de usuario activo, editar, pulsar Guardar preset, confirmar tras descargar respaldo. Si la conexión se pierde, reconectar y verificar el journal; nunca repetir envíos automáticamente. El prototipo Python y ToneGrid validaron Momentary CC; los demás modos, tipos y el renombrado son experimentales hasta comprobarlos físicamente. No actualización de firmware.
Imagen de referencia del producto: Sonicake, https://www.sonicake.com/products/pocket-control (fotografía oficial). Interfaz del controlador: esquema original.

## Funciones v0.2
- Biblioteca de usuario y consulta de fábrica (experimental; sin escritura de fábrica).
- Renombrado, edición de grupos, reordenación, copia de configuración editable desde un backup, plantilla ToneGrid y exportación.
- Guardado físico con snapshot fresco, backup en almacenamiento local y descarga, confirmación y nuevo preflight tras confirmación. Solo un envío, CRC y lectura posterior; un journal bloquea envíos si falta verificar.
- Monitor MIDI y asociaciones de bancos locales basadas en un evento real capturado; no se presupone que los bancos emitan MIDI.
- Los campos EXP, SysEx sin especificación y cambio de preset activo por software quedan preservados/excluidos.

## Correcciones v0.2.1 (POC-10)
- El monitor distingue mensajes de sistema de mensajes de canal; MIDI Learn ignora reloj, Active Sensing, mensajes de modo de canal (CC120–127) y datos inválidos. Cambiar o perder la entrada desarma y limpia la captura sin alterar asociaciones ya guardadas.
- Una desconexión con escritura pendiente indica resultado desconocido y requiere relectura; sin reenvíos ni cambios de protocolo.

## v0.3.0 (POC-11)
- Planificar correspondencias por ID interno QCT-4, sonido y cadena de efectos opcional sin conectar el pedal. Evento MIDI no verificado hasta capturarlo; no equivale a sincronización con ToneGrid.
- Importar y exportar asociaciones entre navegadores; formato v2 acepta exportaciones v1, validación completa antes de guardar y conflictos conservan las asociaciones existentes. Sin cambios en BLE, MIDI de salida ni presets físicos.
