function plainDoc(text = '') {
  return { type: 'doc', content: String(text).split(/\r?\n/).map(line => ({ type: 'paragraph', ...(line ? { content: [{ type: 'text', text: line }] } : {}) })) };
}
module.exports = { plainDoc };
