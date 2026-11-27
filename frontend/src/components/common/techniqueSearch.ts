// The search field of the DeTT&CT matrix (Search techniques) and of the MaGMa heatmap.

/** Whether a technique is found by what is typed: in its name or ID, ignoring case; every technique while nothing is. */
export function matchesSearch(technique: { name: string; external_id: string }, query: string): boolean {
  if (!query) {
    return true;
  }
  const typed = query.toLowerCase();
  return technique.name.toLowerCase().includes(typed) || technique.external_id.toLowerCase().includes(typed);
}
