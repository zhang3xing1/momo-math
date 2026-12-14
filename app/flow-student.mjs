export function studentView(p) {
  const source = (q) => {
    const safe = Object.fromEntries(
      ['book', 'term', 'page', 'pdf', 'number', 'kind', 'referenceOnly', 'subquestion', 'part']
        .filter((k) => ['string', 'number', 'boolean'].includes(typeof q.source?.[k]))
        .map((k) => [k, q.source[k]]),
    );
    if (q.source?.kind === 'original' && Array.isArray(q.sourcePages) && q.sourcePages.length > 1)
      safe.pdfPages = q.sourcePages.filter(Number.isInteger);
    return safe;
  };
  const diagrams = new Set(['spinner', 'semicut', 'ringcut', 'ringarea', 'squaresectors']);
  const safeMaterial = (q) =>
    p.studentPresentationVersion === 2
      ? {
          ...(Array.isArray(q.options) &&
          q.options.length &&
          q.options.every((option) => typeof option === 'string' && option.trim())
            ? { options: [...q.options] }
            : {}),
          ...(typeof q.studentContext === 'string' && q.studentContext.trim()
            ? { studentContext: q.studentContext }
            : {}),
          ...(['drawing', 'proof'].includes(q.studentWorkspace)
            ? { studentWorkspace: q.studentWorkspace }
            : {}),
        }
      : {};
  return {
    id: p.id,
    createdAt: p.createdAt,
    count: p.items.length,
    term: p.options.term,
    scopeTitle: '数学学习检查',
    items: p.items.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      source: source(q),
      ...safeMaterial(q),
      diagram:
        typeof q.diagram === 'string' &&
        /^(?:data:image\/(?:png|webp|svg\+xml|jpeg|gif);base64,|\/sources\/)/.test(q.diagram)
          ? q.diagram
          : null,
      figure: diagrams.has(q.figure) ? q.figure : null,
      table: q.table
        ? { headers: q.table.headers.map(String), rows: q.table.rows.map((r) => r.map(String)) }
        : null,
    })),
  };
}
