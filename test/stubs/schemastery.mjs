// test-only module resolution stubs
//
// The schemastery stub records `.default(v)` values on each node so tests can
// verify that hand-mirrored literals (like APPLY_DEFAULTS) stay in sync with
// the Config schema itself.
function chain() {
  const node = {
    __default: undefined,
    default(value) {
      node.__default = value
      return node
    },
    description() {
      return node
    },
  }
  return node
}

export default {
  object: (schema) => ({ type: 'object', schema }),
  string: chain,
  number: chain,
  natural: chain,
  boolean: chain,
}
