/** Keeps the open record in the address, so a reload or a shared link returns to it. */
export function rememberItem(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('item', id);
  else url.searchParams.delete('item');
  window.history.replaceState(null, '', url.pathname + url.search);
}
