# Decisiones

| Decisión | Por qué | Qué se descartó |
|---|---|---|
| **Las reglas de permisos viven en Postgres:** RLS para leer, funciones para escribir | Se cumplen aunque falle una pantalla o alguien llame directamente a la API | Comprobarlo solo en el servidor web |
| **El responsable sale de la tabla `categories`** | Cambiar de responsable es cambiar un dato, sin desplegar. Los tickets ya asignados conservan el suyo | Una relación fija en el código |
| **La cola está en la base**, con reservas que caducan a los 150 s | Sobrevive a cerrar la página y dos procesos no se pisan | Un servicio de colas aparte: demasiado para este volumen |
| **Un despertador (`pg_cron`) reintenta lo pendiente:** a los 5 min, a los 15 y luego cada hora, hasta 24 h | Si el proveedor cae, la mesa se recupera sola | Depender de que el admin pulse «Reintentar» |
| **Confianza en tres niveles, con criterios escritos** | Es explicable: cada nivel tiene una definición. No es exacta: entre pasadas, algunos correos cambian de alta a media | Un porcentaje, que los modelos no calibran bien |
| **Solo la confianza baja y los intentos de dar órdenes van a revisión** | Con la media dentro eran 28 de 50 correos, una cola que nadie revisaría. El precio: los errores vistos salieron con confianza media y ya no avisan | Revisar también la media |
| **Segunda opinión solo con confianza baja** | Gasta llamadas donde hay duda | Pedir tres opiniones para todo |
| **15 s de espera en la primera llamada y, si se cuelga, al modelo de reserva** | Un modelo colgado no se arregla repitiendo | Reintentar siempre el mismo |
| **Los cambios dicen desde qué estado parten** | Si otra persona movió el ticket antes, se avisa en vez de pisarlo | Que gane el último |
| **Arquitectura hexagonal ligera** | El núcleo se prueba sin red y el proveedor se cambia en un sitio | Capas e interfaces completas para todo |
| **Reiniciar la demo comprueba antes que un modelo responde** | Evita borrar los tickets y quedarse sin poder clasificarlos | Borrar primero |
