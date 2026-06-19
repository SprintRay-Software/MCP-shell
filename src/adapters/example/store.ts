export interface ExampleStatus {
  adapter: 'example'
  ready: boolean
  items: number
}

export interface ExampleStore {
  ready: () => Promise<void>
  status: () => ExampleStatus
  setReady?: (ready: boolean) => void
}

export function createExampleStore(initialReady = true): ExampleStore {
  let isReady = initialReady
  const items = new Map([['demo', 'Example item']])

  return {
    async ready() {
      if (!isReady) {
        throw new Error('example_store_not_ready')
      }
    },
    status() {
      return {
        adapter: 'example',
        ready: isReady,
        items: items.size,
      }
    },
    setReady(ready) {
      isReady = ready
    },
  }
}
