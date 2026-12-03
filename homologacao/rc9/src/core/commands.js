function commitDraft(current, mutate, persistCandidate) {
  const draft = JSON.parse(JSON.stringify(current));
  mutate(draft);
  return persistCandidate(draft) === true;
}

async function commitDraftAsync(current, mutate, persistCandidate) {
  const draft = structuredClone(current);
  mutate(draft);
  return (await persistCandidate(draft)) === true;
}
