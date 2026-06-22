export interface ExampleStatus {
  adapter: 'example'
  ready: boolean
  items: number
}

export interface ExampleStore {
  ready: () => Promise<void>
  status: () => ExampleStatus
  incrementCounter: (name: string, by: number) => number
  counter: (name: string) => number
  setReady?: (ready: boolean) => void
}

export function createExampleStore(initialReady = true): ExampleStore {
  let isReady = initialReady
  const items = new Map([['demo', 'Example item']])
  const counters = new Map<string, number>()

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
    incrementCounter(name, by) {
      const value = (counters.get(name) ?? 0) + by
      counters.set(name, value)
      return value
    },
    counter(name) {
      return counters.get(name) ?? 0
    },
    setReady(ready) {
      isReady = ready
    },
  }
}
