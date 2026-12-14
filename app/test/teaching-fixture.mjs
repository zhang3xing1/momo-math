// A synthetic profile with explicit confirmation of each current method revision.
export function taughtProfile(catalogs, year = '2026') {
  const profile = {taught:{}, taughtRevisions:{}, papers:[], results:{}, imports:[]};
  for (const [term, book] of Object.entries(catalogs)) {
    const scope = `${year}:${term}`;
    profile.taught[scope] = book.methods.map(m => m.id);
    profile.taughtRevisions[scope] = Object.fromEntries(book.methods
      .filter(m => (m.methodRevision ?? m.revision) !== undefined)
      .map(m => [m.id, m.methodRevision ?? m.revision]));
  }
  return profile;
}
