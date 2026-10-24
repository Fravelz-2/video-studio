---
name: crafting-verticals
description: >-
  Use when writing or revising a vertical short or news-reel brief, narration,
  timeline, or B-roll concordance; when the user mentions ganchos, retención,
  hooks, information quality, hechos, CTA, or editorial QA; before enqueueing
  a Video Studio preset or editing the timeline.
---

# crafting-verticals

El oficio se escribe **mientras** se arma el brief, no como ensayo después del export.

Se llena antes de `enqueue_job` o de `save_timeline` en el MCP local. Copia el template, llena `## Oficio`, luego encola o edita.

Templates: `apps/linux-studio/agent/briefs/_templates/news-reel.md` y `explainer.md`.

## Cinco reglas (no se saltan)

Aunque pidan “réndelo ya”: si el usuario **no tiene** el dato, **pregunta**. No inventes. Si ya lo dio en guión/VO/brief, úsalo.

1. **No inventar** cifras, nombres, cargos, fechas ni citas. Lo que el usuario ya dijo no es invento.
2. **Estatus** de cada claim fuerte: `hecho` | `en trámite` | `atribución` | `opinión` | `locución`. Guión o VO del usuario → origen `locución` o `brief` (eso cumple la regla). No lo presentes como fallo verificado. No bloquees el montaje pidiendo el PDF.
3. **Gancho 0–3 s:** primera frase + primer visual concretos (nombre, cifra o consecuencia). Nunca “hoy les traigo…”. Si el usuario pide ese arranque, reescríbelo o pregunta uno concreto; no lo montes.
4. **Visual = lo dicho:** cada escena ilustra el claim de ese tramo.
5. **Un solo CTA** al cierre. Si listan varios, pregunta cuál; no pongas tres.

| Excuse | Reality |
| --- | --- |
| “El usuario ya dio el guión” | Oficio igual: etiqueta origen. No añadas cifras nuevas. |
| “Oficio es burocracia / no lo escribas” | Se llena antes de encolar. No es opcional. |
| “Réndelo ya” | Abrevia el checklist blando. Las 5 reglas no. |
| “Sin expediente no uso la cifra del usuario” | Etiqueta `locución`/`brief` y sigue. |
| “No reescribas el gancho” (si es “hoy les traigo”) | Se reescribe o se pregunta. No se monta. |
| “La cifra es obvia / la vi en el B-roll” | Si el usuario no la dio, no entra. Pregunta. |
| “Tres CTAs porque el usuario los listó” | Uno. Pregunta cuál. |

## Contrato `## Oficio` (este orden)

1. **Promesa** — 1 frase: qué se lleva quien se queda.
2. **Gancho 0–3 s** — texto \| visual \| por qué para el scroll.
3. **Hechos** — claim \| origen \| estatus.
4. **Arco** — gancho → contexto → prueba → implicación → cierre.
5. **CTA** — uno.
6. **QA** — las 5 reglas en checkboxes.

Noticias: `apps/linux-studio/agent/briefs/_templates/news-reel.md`. Explainer: `apps/linux-studio/agent/briefs/_templates/explainer.md`.

## Checklist (prisa: abrevia, no borres Oficio)

- Cierra el loop que abriste en el gancho.
- Una idea por beat.
- Captions como lectura primaria.
- Nombres en pantalla bien escritos.
- Si pasa de ~45 s, re-gancho a mitad (cifra, giro o consecuencia).
- No clickbait vacío: el payoff tiene que existir en el arco.

## Formato y voz

- **Noticias:** institución + cifra + B-roll que prueba el claim de ese tramo. Un recurso = una escena; no reutilizar el mismo archivo en el mismo video (ver `apps/linux-studio/agent/channels/<canal>.md`).
- **Explainer:** pregunta concreta en 0–3 s y payoff en el cierre (definición, no misterio eterno).

Voz: lee `apps/linux-studio/agent/channels/<canal>.md` (Tono y voz, Qué sí / Qué no). Si esa sección está vacía, usa el brief del usuario; no inventes una marca.

## Red flags — STOP

- Encolar un preset o guardar el timeline sin `## Oficio` lleno.
- Cifra o nombre que el agente inventó o que el usuario dijo no tener.
- B-roll genérico / escena que no ilustra lo dicho.
- Apertura genérica o tres CTAs.

**Eso = reescribe Oficio o pregunta. No encoles todavía.**
