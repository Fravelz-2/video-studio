import { useLayoutEffect, useRef } from "react";

/** Always-current ref for values read inside layout effects / DnD callbacks. */
export function useLiveRef<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}
