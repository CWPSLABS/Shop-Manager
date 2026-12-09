import { useState } from "react"

// Shows the first N items and grows by `step` each time "Show more" is tapped.
// The count resets whenever resetKey changes (for example when the search text changes).
export function useShowMore<T>(list: T[], resetKey: string, step = 2) {
  const [state, setState] = useState({ key: resetKey, n: step })
  const n = state.key === resetKey ? state.n : step
  return {
    visible: list.slice(0, n),
    remaining: Math.max(0, list.length - n),
    showMore: () => setState({ key: resetKey, n: n + step }),
  }
}