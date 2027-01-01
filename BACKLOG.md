# QCT4 Studio Web / pocket-control-ble
Proyecto QCT4 Studio Web en el workspace Pocket-control-ble. Tareas POC-2 a POC-8, creadas y verificadas el 01/01/2027.

1. **POC-2 · Fundación y protocolo** — portar codec FE/7F, CRC, ACK, fragmentos duplicados a módulos JS independientes; reproducir fixtures reales anonimizados; pruebas de errores. Aceptación: lectura 1600 B, CRC válidos, sin dependencias.
2. **POC-3 · Web Bluetooth de solo consulta** — Chrome HTTPS, selector Pocket Control por nombre, AE01 optionalServices, AF40, identificar, consultar preset activo y lista, releer. Aceptación cloud: transporte simulado; hardware: Chrome Mac. No escritura de configuración aún.
3. **POC-4 · Editor y diseño** — interfaz responsive inspirada en Blood, fotografía de referencia, presets, cuatro footswitches, modos/grupos, editor de mensajes, plantilla ToneGrid, backup local, simulador claramente identificado. Aceptación: editar/cancelar/exportar/importar sin modificar hardware.
4. **POC-5 · Guardar en hardware con seguridad** — tras validar lectura física Web BLE: preflight V02/1.0.9, ID activo, snapshot fresco, diffs, backup, confirmación, envío fragmentado y readback posterior. Rechazar variaciones inesperadas; nunca reintentar automáticamente. Validación Mac + ToneGrid. No reset/firmware. Pendiente.
5. **POC-6 · MIDI monitor y sincronización de bancos** — Web MIDI entradas, validación de CC reales; detectar comportamiento de A+B y C+D; asociación a My Tones sin interferir con bypass. No presentar eventos simulados como reales.
6. **POC-7 · Publicación y QA** — Sites público sin backend ni telemetría, comprobación HTTPS, privacidad y compatibilidad Chrome; documentación, pruebas y checklist físico. iOS: edición offline; BLE depende del navegador.

7. **POC-8 · GitHub y pipeline** — fuente de desarrollo y pruebas automatizadas; cambios mediante ramas y PR.

## Avance v0.2 · 01/01/2027
POC-3 validada por David en Chrome Mac. POC-4/5/6 implementadas en cloud: flujo edición, guardado seguro, consulta fábrica, monitor y asociaciones locales; tests de protocolo y fallos con fixtures. La emisión real del perfil Momentary CC se validó previamente con Python/ToneGrid; escritura desde Chrome, otras modalidades, consulta fábrica y eventos de combinación aún pendientes de observación física (sin bloquear publicación).

8. **POC-9 · Compatibilidad física** — validaciones restantes del hardware (no bloqueantes).
9. **POC-10 · Captura MIDI y desconexiones** — filtro de eventos válidos, desarmado al cambiar/perder entrada y resultado de escritura desconocido con journal pendiente.
