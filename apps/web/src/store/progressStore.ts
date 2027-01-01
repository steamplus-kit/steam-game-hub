import { create } from 'zustand';

export interface ProgressTask {
  id: string;
  label: string;
  total: number;
  done: number;
  status: 'running' | 'completed' | 'failed';
  error?: string;
  startedAt: number;
  completedAt?: number;
}

export interface ProgressStoreState {
  tasks: Record<string, ProgressTask>;
  startProgress: (id: string, label: string, total: number) => void;
  updateProgress: (id: string, done: number) => void;
  completeProgress: (id: string) => void;
  failProgress: (id: string, error: string) => void;
  clearTask: (id: string) => void;
  clearAll: () => void;
  getActiveTask: () => ProgressTask | null;
}

export const useProgressStore = create<ProgressStoreState>((set, get) => ({
  tasks: {},

  startProgress: (id, label, total) => {
    set((state) => ({
      tasks: {
        ...state.tasks,
        [id]: {
          id,
          label,
          total,
          done: 0,
          status: 'running',
          startedAt: Date.now(),
        },
      },
    }));
  },

  updateProgress: (id, done) => {
    set((state) => {
      const task = state.tasks[id];
      if (!task) return state;
      return {
        tasks: {
          ...state.tasks,
          [id]: { ...task, done },
        },
      };
    });
  },

  completeProgress: (id) => {
    set((state) => {
      const task = state.tasks[id];
      if (!task) return state;
      return {
        tasks: {
          ...state.tasks,
          [id]: { ...task, done: task.total, status: 'completed', completedAt: Date.now() },
        },
      };
    });
  },

  failProgress: (id, error) => {
    set((state) => {
      const task = state.tasks[id];
      if (!task) return state;
      return {
        tasks: {
          ...state.tasks,
          [id]: { ...task, status: 'failed', error, completedAt: Date.now() },
        },
      };
    });
  },

  clearTask: (id) => {
    set((state) => {
      const { [id]: _, ...rest } = state.tasks;
      return { tasks: rest };
    });
  },

  clearAll: () => {
    set({ tasks: {} });
  },

  getActiveTask: () => {
    const { tasks } = get();
    return Object.values(tasks).find((t) => t.status === 'running') ?? null;
  },
}));
