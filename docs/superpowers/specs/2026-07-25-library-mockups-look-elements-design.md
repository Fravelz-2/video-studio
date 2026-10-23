# Biblioteca, Mockups, Fondos y Elementos

**Date:** 2026-07-25  
**Status:** Approved  
**Approach:** Cambios acotados por panel (no módulo Recursos unificado)

## Goal

- Organizar medios importados en lista con carpetas.
- Tratar mockups como recursos (módulo propio), no como ajustes.
- Que el look de Fondos afecte el lienzo 16:9 exportable, no el chrome de la UI.
- Permitir arrastrar elementos del catálogo al reproductor o al timeline con duración de 10 s.

## 1. Biblioteca (Medios)

### UI

- Quitar el `<select>` de filtro por tipo (Todos / Video / Audio / Imágenes) y el botón de filtro asociado.
- Sustituir la cuadrícula por **vista lista**: miniatura/icono, nombre, tipo, duración si aplica.
- Mantener búsqueda por nombre.
- Mantener drag al timeline y doble clic para colocar (comportamiento actual).
- Botón **Nueva carpeta**.
- Navegación: carpetas planas (un nivel). Entrar en carpeta; volver a raíz con breadcrumb o “Atrás”.
- Mover assets: arrastrar a carpeta o acción de menú/contexto.
- Celda/fila de **Importar** al final de la lista (raíz o carpeta actual).

### Datos

Persistir en el proyecto (sin migración Prisma):

```ts
studio.mediaLibrary = {
  folders: Array<{ id: string; name: string }>,
  assetFolderIds: Record<string, string | null>, // assetId → folderId | null (raíz)
}
```

- Nuevos imports se asignan a la carpeta actual (o raíz).
- Assets sin entrada en `assetFolderIds` se tratan como raíz.
- Se guarda con el autosave / JSON del proyecto existente.

### Fuera de alcance (Biblioteca)

- Carpetas anidadas.
- Vista cuadrícula conmutable.
- Filtro por tipo.

## 2. Mockups + Ajustes

### Módulo Mockups (nuevo ítem en `ModuleNav`)

- Catálogo en **lista**: sección Mockup 2D, sección Mockup 3D.
- Selección actual resaltada; “Ninguno” / `none` como hoy.
- Si hay dispositivo 3D activo: preview + sliders de pose (mover desde el panel actual).
- `setMockup` y estado en `studio.mockup` sin cambios de modelo.

### Módulo Ajustes

- Solo **Apariencia** (tema) + **exportación** (`ClientExportInline`).
- Sin secciones Mockup 2D / 3D.
- Renombrar título a “Ajustes” (quitar “/ Mockups”).
- Actualizar label en menús (“Ajustes / mockups” → “Ajustes”).

### Navegación

- Añadir `EditorModuleId` p. ej. `"mockups"`.
- `StudioShell` enruta `mockups` → panel de mockups; `ajustes` → panel de ajustes limpio.
- Extraer de `MockupPanel` las secciones de tema/export a un `SettingsPanel` (o equivalente) para no mezclar responsabilidades.

## 3. Fondos (look del canvas)

### Problema

Hoy `VideoCanvas` aplica `backgroundKind` / wallpaper / color, `padding` y `blur` al contenedor exterior del preview (área fuera del frame 16:9). El usuario necesita que afecten el **lienzo de composición** (frame aspect-ratio), que es lo exportado.

### Comportamiento objetivo

- Color / wallpaper / padding / blur / cornerRadius / shadow se aplican **dentro del frame 16:9**.
- El área gris del panel del reproductor (fuera del frame) no usa el look.
- Padding reduce el área del clip dentro del frame (clip inset sobre el fondo).
- Blur / corners / shadow enmarcan el contenido del clip dentro del frame, no el stage exterior.
- `draw-frame` / export cliente deben seguir la misma geometría (preview ≡ export).

### Fuera de alcance (Fondos)

- Reorganizar wallpapers en carpetas de usuario.
- Cambiar Fondos a vista lista (queda el panel actual salvo el fix de geometría).

## 4. Elementos — click y drag

### Click (existente, ajustado)

- Sigue añadiendo el elemento al canvas.
- Coherencia con drop: el elemento queda temporizado **desde el playhead actual durante 10 s** (`startTime = playhead`, `endTime = playhead + 10`).

### Drag (nuevo)

Usar PDND como en `docs/superpowers/specs/2026-07-24-editor-dnd-design.md`.

| Destino | Resultado |
| --- | --- |
| Reproductor / capa del canvas | Crea **canvas element** en posición del drop (x/y %); `startTime = playhead`, `endTime = playhead + 10` |
| Cualquier pista del timeline (incl. audio) | Crea el mismo tipo de **canvas element** temporizado (no un clip de pista). `startTime` = tiempo del drop en la regla; `endTime = startTime + 10`. Posición x/y por defecto (como el click). La pista solo aporta el tiempo; los elementos visuales no viven en pistas de audio |

Payload sugerido: `studio-catalog-element` con discriminante `{ kind: "image" \| "svg" \| "text", ...datos del ítem }`.

### Modelo

Añadir a `CanvasElementBase` (opcionales para compatibilidad):

```ts
startTime?: number; // segundos timeline
endTime?: number;
```

- Si ambos faltan (proyectos viejos): visible siempre (comportamiento actual).
- Si están definidos: el preview y el export solo dibujan el elemento cuando `playhead ∈ [startTime, endTime)`.

### Capas / inspector

- Sin cambio de UX obligatorio en v1; al seleccionar, se puede mostrar el rango si ya hay UI de tiempo; si no, solo el comportamiento de visibilidad.

### Fuera de alcance (Elementos)

- Carpetas de usuario en el catálogo.
- Cambiar la grilla del catálogo a lista (no requerido en este spec).
- Elementos de audio reales en pista de audio.

## 5. Arquitectura / archivos tocados

| Área | Archivos principales |
| --- | --- |
| Biblioteca | `MediaLibrary.tsx`, `project-store` / `studio-extras` (`mediaLibrary`) |
| Mockups / Ajustes | `MockupPanel.tsx` → split, `ModuleNav`, `StudioShell`, `HeaderMenus`, `project-store` (`EditorModuleId`) |
| Fondos | `VideoCanvas.tsx`, `draw-frame.ts` / export cliente |
| Elementos | `ElementsPanel.tsx`, `studio-extras.ts`, `VideoCanvas` / resolve visibility, drag-and-drop helpers, timeline drop targets |
| Tipos | `packages/core/src/studio-extras.ts`, reexports |

## 6. Error handling / edge cases

- Carpeta borrada: assets de esa carpeta vuelven a raíz.
- Asset huérfano en `assetFolderIds` (id inexistente): tratar como raíz.
- Drop de catálogo en pista bloqueada: no-op (igual que clips).
- `endTime <= startTime`: forzar mínimo 0.1 s o 10 s por defecto al crear.
- Playhead negativo o NaN: clamp a 0.

## 7. Testing (manual / unitario ligero)

- Biblioteca: crear carpeta, mover asset, recargar proyecto → persistencia.
- Mockups en módulo propio; Ajustes sin mockups.
- Fondos: wallpaper visible solo dentro del 16:9; padding inset del clip; export coincide.
- Elementos: click → 10 s desde playhead; drag a canvas en posición; drag a timeline con start del drop; no dibujar fuera del rango.

## Out of scope (global)

- Módulo “Recursos” unificado.
- Carpetas en Mockups / Fondos / Elementos.
- Persistencia de carpetas de medios en tablas Prisma.
- Filtro por tipo de medio en Biblioteca.
