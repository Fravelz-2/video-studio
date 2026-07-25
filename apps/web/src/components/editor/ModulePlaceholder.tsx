"use client";

type Props = {
  moduleId: "transiciones";
};

/** Only remaining nav placeholder — other modules have real panels. */
export function ModulePlaceholder({ moduleId }: Props) {
  if (moduleId !== "transiciones") return null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="border-b border-border px-6 py-4">
        <h2 className="text-sm font-medium">Transiciones</h2>
        <p className="text-base text-muted">Próximamente</p>
      </div>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-6 py-4">
        {["Fundido", "Disolver", "Wipe", "Zoom", "Slide"].map((item) => (
          <button
            key={item}
            type="button"
            disabled
            className="w-full rounded-md border border-border px-3 py-2 text-left text-xs text-muted opacity-50"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  );
}
