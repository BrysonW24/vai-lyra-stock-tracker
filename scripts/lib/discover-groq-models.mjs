/** Model-list data is discovery only: an entry is never approved for free inference here. */
export function newGroqModels(payload, reviewed) {
  if (!Array.isArray(payload?.data)) throw new Error('Groq model list is malformed');
  const ids = payload.data
    .filter((model) => model && typeof model.id === 'string' && model.active !== false)
    .map((model) => model.id)
    .filter((id) => /^[a-z0-9][a-z0-9._/-]{1,127}$/i.test(id) && !reviewed.has(`groq:${id}`));
  return [...new Set(ids)].sort().map((id) => ({ id, review: 'free-tier and task fit required' }));
}
