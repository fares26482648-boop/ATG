/** Generic reusable object pool to minimize garbage collection spikes in the render loop */
export class ObjectPool<T> {
  private pool: T[] = [];
  private active = new Set<T>();
  private factory: () => T;
  private resetFn: (item: T) => void;

  constructor(factory: () => T, resetFn: (item: T) => void, initialSize = 0) {
    this.factory = factory;
    this.resetFn = resetFn;
    for (let i = 0; i < initialSize; i++) {
      this.pool.push(this.factory());
    }
  }

  acquire(): T {
    const item = this.pool.pop() ?? this.factory();
    this.resetFn(item);
    this.active.add(item);
    return item;
  }

  release(item: T): void {
    if (!this.active.delete(item)) return;
    this.pool.push(item);
  }

  getActiveCount(): number {
    return this.active.size;
  }

  getAvailableCount(): number {
    return this.pool.length;
  }

  clear(disposeFn?: (item: T) => void): void {
    if (disposeFn) {
      this.pool.forEach(disposeFn);
      this.active.forEach(disposeFn);
    }
    this.pool.length = 0;
    this.active.clear();
  }
}
