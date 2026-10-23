type SpinnerProps = {
  className?: string;
  size?: "sm" | "md" | "lg";
};

const sizeClass = {
  sm: "size-3.5 border-[1.5px]",
  md: "size-5 border-2",
  lg: "size-7 border-2",
} as const;

export function Spinner({ className = "", size = "md" }: SpinnerProps) {
  return (
    <span
      aria-hidden
      className={`inline-block shrink-0 animate-spin rounded-full border-accent border-r-transparent ${sizeClass[size]} ${className}`}
    />
  );
}
