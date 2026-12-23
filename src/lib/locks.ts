export async function withExclusiveLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  if (typeof navigator === 'undefined' || !navigator.locks) {
    return task()
  }
  return navigator.locks.request(`savr:${name}`, { mode: 'exclusive' }, task)
}
