export type ShortcutRow = { keys: string; desc: string };

export type ShortcutSection = {
  title: string;
  hint?: string;
  rows: ShortcutRow[];
};

export const shortcutSections: ShortcutSection[] = [
  {
    title: "Transporte",
    rows: [
      { keys: "Space", desc: "Reproducir / pausar" },
      { keys: "K", desc: "Pausar" },
      { keys: "L", desc: "Reproducir (sube velocidad 1 → 1.5 → 2)" },
      { keys: "J", desc: "Bajar velocidad o saltar −1s" },
    ],
  },
  {
    title: "Edición",
    rows: [
      { keys: "S", desc: "Dividir selección en el playhead (o a la mitad si el playhead está fuera)" },
      { keys: "Delete / Backspace", desc: "Eliminar selección (elemento → zoom → clip)" },
      { keys: "M", desc: "Añadir marcador en el playhead" },
      { keys: "Ctrl+Z / Cmd+Z", desc: "Deshacer" },
      { keys: "Ctrl+Shift+Z / Cmd+Shift+Z", desc: "Rehacer" },
    ],
  },
  {
    title: "Herramientas",
    rows: [
      { keys: "V", desc: "Herramienta seleccionar" },
      { keys: "A", desc: "Multi-selección (clic alterna clips)" },
      { keys: "B", desc: "Razor: línea de corte sigue el cursor; clic divide el clip" },
      { keys: "Ctrl/Cmd+clic", desc: "Añadir / quitar clip de la selección" },
      { keys: "Shift+clic", desc: "Seleccionar rango en la misma pista" },
    ],
  },
  {
    title: "Timeline y navegación",
    rows: [
      { keys: "= / -", desc: "Acercar / alejar timeline" },
      { keys: "Home / End", desc: "Ir al inicio / final" },
      { keys: "← / →", desc: "Frame anterior / siguiente" },
      { keys: "Shift+← / Shift+→", desc: "Saltar ±1 segundo" },
    ],
  },
  {
    title: "Archivo y UI",
    rows: [
      { keys: "Ctrl+S / Cmd+S", desc: "Guardar proyecto ahora" },
      { keys: "Ctrl+E / Cmd+E", desc: "Abrir exportar MP4" },
      { keys: "? / Ctrl+/", desc: "Mostrar atajos" },
      { keys: "Esc", desc: "Cerrar modal / cancelar gesto / deseleccionar" },
    ],
  },
];
