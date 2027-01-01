# Pocket Control BLE · QCT4 Studio Web — v0.1

[Editor público](https://pocket-control-studio.dampechidna33.chatgpt.site) · [Documentación técnica](https://qct4-studio.dampechidna33.chatgpt.site)

Proyecto no oficial e independiente, no afiliado a Sonicake. Fuente principal de desarrollo: este repositorio; publicación estática en Sites.
Aplicación estática sin backend, módulos ES nativos, CSS responsive. No JavaFX, Java ni instalaciones. Web Bluetooth requiere HTTPS, gesto de usuario, Chrome compatible y permisos del sistema. Conecta solo AF40 del servicio AE01; solo opcodes de consulta. No envía mutaciones de preset en esta versión. Los presets/exportaciones no se transmiten al host; el simulador tiene estado exclusivamente en memoria. Web MIDI solicita acceso sin SysEx y muestra eventos de entrada reales. iOS tiene modo offline y simulación aunque no pueda usar Web Bluetooth.
## QA
`npm test`: CRC, tramas reales anonimizadas, ACK, duplicados, corrupción, edición inmutable, exportación, simulación.
Hardware: abrir URL publicada como página de primer nivel desde Chrome Mac, cerrar otras apps BLE, encender QCT4, Conectar, permitir Pocket Control BLE, revisar firmware, 16 presets, activo y cuatro grupos. La escritura permanece desactivada hasta validar la lectura en navegador. No repetir envíos. No actualización de firmware.
Imagen de referencia del producto: Sonicake, https://www.sonicake.com/products/pocket-control (fotografía oficial). Interfaz del controlador: esquema original.
