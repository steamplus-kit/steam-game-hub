import { OnlineStatus } from '@steam/shared';

export type OfflineStatusCallback = (status: OnlineStatus) => void;

export class OfflineManager {
  private status: OnlineStatus = 'online';
  private callbacks: Set<OfflineStatusCallback> = new Set();

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.setStatus('online'));
      window.addEventListener('offline', () => this.setStatus('offline'));
      this.status = navigator.onLine ? 'online' : 'offline';
    }
  }

  private setStatus(status: OnlineStatus): void {
    this.status = status;
    this.callbacks.forEach(cb => cb(status));
  }

  getStatus(): OnlineStatus {
    return this.status;
  }

  onStatusChange(callback: OfflineStatusCallback): () => void {
    this.callbacks.add(callback);
    return () => this.callbacks.delete(callback);
  }

  isOnline(): boolean {
    return this.status === 'online';
  }
}
