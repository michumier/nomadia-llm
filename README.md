# Nomadia · Mesa de soporte

Los correos de soporte entran en crudo, un LLM decide qué equipo debe actuar primero y cada responsable los trabaja en su tablero. El administrador lo ve todo, revisa las dudas y corrige.

**Web:** https://nomadia-llm.vercel.app · **Repositorio:** https://github.com/michumier/nomadia-llm

| Usuario | Correo | Contraseña |
|---|---|---|
| Administración | `admin@nomadia.example` | `demo-admin-nomadia` |
| Lucía Ferrer · Reservas | `lucia@nomadia.example` | `demo-lucia-nomadia` |
| Marc Oliver · Facturación | `marc@nomadia.example` | `demo-marc-nomadia` |
| Irene Salas · Incidencias | `irene@nomadia.example` | `demo-irene-nomadia` |
| Dani Pons · Soporte técnico | `dani@nomadia.example` | `demo-dani-nomadia` |

Son contraseñas públicas, solo para esta demo. El login tiene botones que las rellenan.

**Para verlo en directo:** entra como Administración y pulsa «Reiniciar demo», al final de la portada. Borra los tickets importados (los 50 del archivo de ejemplo y los de cualquier JSON que se haya subido; las altas manuales se quedan salvo que marques la casilla para borrarlas), vuelve a importar los 50 y el modelo los clasifica delante de ti en algo más de un minuto.

## Cómo funciona

```mermaid
flowchart LR
  A[JSON o alta manual] --> B[(Cola en Postgres)]
  B --> C{LLM + esquema zod}
  C -- válida --> D[Responsable según la tabla categories]
  D --> E[Tablero, en «Nuevo»]
  C -- confianza baja --> F[Segunda opinión: mayoría de 3] --> D
  D -- confianza baja o intento de dar órdenes --> G[Además, revisión del admin]
  C -- fallo técnico --> H[«Sin clasificar»] -- reintento automático --> B
```

- **Importar:** desde el panel del admin, con el progreso en directo, o con `npm run importar`. Acepta cualquier JSON con el formato del enunciado. Los correos erróneos se señalan y el resto entra; repetir la importación no duplica; si un id ya existe con otro contenido, se avisa. Probado con un archivo de 100 con 3 erróneos: los señaló y entraron los otros 97. Eran copias casi iguales de los 50, así que prueba la carga, no el acierto.
- **Cola:** se procesa en lotes de 5 que se pueden pausar, cerrar y reanudar. Las reservas en la base evitan que dos pestañas clasifiquen el mismo correo.
- **Código:** `src/nucleo` (reglas, sin dependencias de Supabase ni del proveedor), `src/adaptadores` (Supabase, NVIDIA, web) y `src/montaje.ts`, que los une. Cambiar de proveedor de LLM es cambiar un adaptador.

## Decisiones ante ambigüedades

| Duda del enunciado | Qué hago | Por qué |
|---|---|---|
| El correo implica a **dos equipos** | Va al que desbloquea antes al cliente; el otro queda como segunda opción | En MAIL-006 falla el portal, pero lo urgente es cancelar a mano: Reservas |
| El hotel no tiene la reserva y **aún no han viajado** (MAIL-041) | Reservas | Incidencias empieza cuando el servicio ya debía prestarse |
| El admin **corrige la categoría** | Cambia el responsable y el ticket vuelve a «Nuevo» | El nuevo responsable aún no lo ha visto. La propuesta del modelo se conserva |
| ¿El admin **mueve estados**? | Sí, y queda en el historial con su nombre | El enunciado no lo aclara, y el admin necesita poder intervenir |
| El modelo **no está seguro** | Propone siempre una categoría; si la confianza es baja, va además a revisión | «Sin clasificar» queda solo para fallos técnicos |

Las decisiones de arquitectura (permisos en la base, cola, reintentos, segunda opinión…) están en [docs/DECISIONES.md](docs/DECISIONES.md), con lo que descarté en cada una.

## El clasificador

**Modelo: Nemotron 3.5 Lightning (30B), en el acceso gratuito de NVIDIA**, con Nemotron 3.5 Super (120B) de reserva. Busqué modelos gratuitos que devolvieran JSON con esquema. Estos son los candidatos:

| Modelo | Prompt | Acierto en los 50 | Qué pasó |
|---|---|---|---|
| **Nemotron Lightning** | **v3** | **100 % · 100 % · 100 %** | El elegido: unos 2 s por llamada (mediana) y ningún fallo técnico |
| Nemotron Lightning | v2 | 98 % · 94 % · 92 % | 8 fallos en 150: sobre todo confundía bonos y condiciones de cancelación con facturación; 2 fueron técnicos |
| **Nemotron Super 120B** | **v3** | **100 % · 100 % · 100 %** | La reserva: también unos 2 s y sin fallos. Duda menos: confianza media en 4 de 50, frente a unos 24 |
| Qwen4 35B | v1 | 98 % (una pasada) | Iba a ser la reserva, pero dejó de responder |
| Nemotron Ultra 550B | — | Sin medir | El servicio no estaba disponible |

Cada porcentaje es una pasada completa (Qwen se midió con el primer prompt). **Ojo con ese 100 %:** es contra las etiquetas que aprobé yo, y el prompt se ajustó mirando esos mismos 50 correos. Dice que las reglas son coherentes, no que acierte siempre: en la primera importación de la web publicada acertó 49 de 50 (MAIL-002, que reclama un cargo por cancelación, fue a Reservas con confianza media y no a Facturación). Al reiniciar la demo acertó los 50: el resultado puede cambiar entre importaciones. Resultados en `eval/resultados/`; se repite con `npm run eval -- --runs 3 --sin-reserva`.

**Prompt** (`src/nucleo/dominio/prompt.ts`): qué entra en cada equipo, la regla de «quién actúa primero» con sus casos frontera y seis ejemplos inventados. La primera versión acertaba 49 de 50 con reglas calcadas de los correos de prueba; la reescribí con reglas generales. No contiene ningún correo del conjunto, y la aplicación nunca lee las etiquetas.

**Esquema** (`clasificacion.ts`): evidencias → motivo → categoría → alternativa → confianza → urgente → resumen → intento de dar órdenes. El modelo justifica antes de decidir. Las evidencias que no están literalmente en el correo se descartan; las del cuerpo se subrayan en la carta.

| Caso | Qué pasa |
|---|---|
| Confianza **alta** | Al tablero del responsable |
| Confianza **media** | Al tablero, con la confianza y la segunda opción a la vista. No va a revisión: con el modelo principal era la mitad de los correos y una cola así nadie la mira. A cambio, un error con confianza media no avisa; el admin puede corregirlo desde la carta |
| Confianza **baja** | Dos opiniones más, decide la mayoría y va a revisión. Con los 50 no ha llegado a saltar; está probado con respuestas simuladas |
| **Fallo técnico** (caída, tiempo agotado, respuesta que no cumple el esquema) | Otro intento y el modelo de reserva. Si no hay manera, «Sin clasificar», con reintento automático durante 24 h o cuando el admin quiera |
| El correo **da órdenes al modelo** (MAIL-017) | Va escapado y marcado como dato, y el modelo no tiene herramientas: solo clasifica. Si detecta el intento, el ticket va siempre a revisión |

## Seguridad

- **Permisos en la base:** con RLS cada responsable solo lee sus tickets, y nadie puede escribir directamente en las tablas. Los cambios pasan por dos funciones que comprueban quién eres. Hay tests con sesiones reales.
- **Secretos solo en el servidor.** Registro público cerrado, y topes de tamaño, de altas y de llamadas al LLM por minuto.
- **La web:** las rutas de la API del admin piden su sesión y que la petición venga de esta misma web (la de la cola, que llama la base de datos cada 5 minutos, va con un secreto propio); el correo se pinta siempre como texto, nunca como HTML; y la web no se puede meter en un marco de otra página.
- **Riesgo asumido:** quien use una cuenta de demostración puede cambiar su contraseña. `npm run demo:preparar` las restaura.

## Cómo he usado la IA

Lo he desarrollado con Claude Code. La IA ha escrito el código, los tests y el borrador de este README; las decisiones importantes son mías.

- **Decidí yo:** modelo de datos y permisos, proveedor, que el modelo proponga siempre y solo la confianza baja vaya a revisión, las etiquetas, la dirección visual y qué quedaba fuera. Los ajustes finos (tiempos de espera, redacción del prompt, elección entre los modelos candidatos) los propuso la IA con las mediciones delante. Pedí que los fallos se reintentaran solos y una arquitectura hexagonal (aplicada en versión ligera).
- **Corregí su propuesta:** la IA planteaba que el admin no moviera tickets y decidí que sí. Mandaba también a revisión la confianza media y lo quité al probar la web: eran 28 de 50 correos. También rechacé bloquear el cambio de contraseña de las cuentas de demostración.
- **Un agente construía y otro revisaba sin tocar el código.** Así aparecieron fallos que los tests no veían: un prompt calcado de los correos de prueba, una evaluación que atribuía al modelo principal aciertos del de reserva, y una comprobación de «otro lo movió antes» que se saltaba con un valor nulo.

## Qué he dejado fuera

- Responder a los clientes o recibir correo real: los correos entran por archivo.
- Elegir la categoría a mano en un «Sin clasificar»: solo se reintenta.
- Gestionar usuarios y cambiar responsables desde la interfaz: hoy se hace en la base.
- Tiempo real, modo oscuro y pantalla de aciertos.
- Paginación: pensado para cientos de tickets, no para más de 1.000.

## Con más tiempo

1. Medir con correos nuevos, etiquetados por las propias responsables.
2. Usar las correcciones del admin como medida continua del acierto, y con ellas decidir qué tickets de confianza media conviene revisar.
3. Un proveedor de pago: el acceso gratuito de NVIDIA es para pruebas, y durante el desarrollo dos de los cuatro modelos candidatos no respondían o dejaron de hacerlo.
4. Tiempo real en los tableros y paginación.

## Arrancar en local

Necesitas Node 22 o superior, Docker y una clave de [NVIDIA](https://build.nvidia.com).

```bash
npm ci
npx supabase@2.114.0 start            # crea la base con las migraciones
cp .env.example .env.local    # claves de `npx supabase@2.114.0 status -o env`, la de NVIDIA y los dos modelos:
                              #   LLM_MODEL=nvidia/nemotron-3.5-lightning-30b-a3b
                              #   LLM_FALLBACK_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
npm run demo:preparar         # 5 usuarios y 4 categorías
npm run dev                   # http://localhost:3000
```

Después, importa desde el panel del admin o con `npm run importar -- otro-archivo.json`. Tests: `npm test` y `npm run test:db` (este vacía la base local).

El reintento automático necesita la web desplegada, el mismo `COLA_SECRET` en la web y en la base, y `npm run cola:configurar`. En local, usa «Reintentar».
