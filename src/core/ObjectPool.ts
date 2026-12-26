export interface Poolable {
  active: boolean;
  reset(): void;
}

export class ObjectPool<T extends Poolable> {
  private readonly items: T[] = [];
  private readonly factory: () => T;
  private readonly maxSize: number;

  constructor(factory: () => T, initialSize: number, maxSize = 1024) {
    this.factory = factory;
    this.maxSize = maxSize;
    for (let i = 0; i < initialSize; i++) {
      const item = this.factory();
      item.active = false;
      this.items.push(item);
    }
  }

  public acquire(): T | null {
    for (let i = 0; i < this.items.length; i++) {
      if (!this.items[i].active) {
        const item = this.items[i];
        item.active = true;
        return item;
      }
    }
    if (this.items.length < this.maxSize) {
      const item = this.factory();
      item.active = true;
      this.items.push(item);
      return item;
    }
    return null;
  }

  public release(item: T): void {
    item.active = false;
    item.reset();
  }

  public forEachActive(callback: (item: T) => void): void {
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) {
        callback(this.items[i]);
      }
    }
  }

  public get activeCount(): number {
    let count = 0;
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i].active) count++;
    }
    return count;
  }
}
