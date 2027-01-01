import { createContext, useContext, useMemo, useCallback, useState } from 'react';
import { AIClient } from '../client/AIClient.js';
import type { AIClientOptions, AIModelConfig } from '../client/types.js';

interface SteamAIContextValue {
  client: AIClient;
  models: AIModelConfig[];
  updateModels: (models: AIModelConfig[]) => void;
  setDefaultModel: (modelId: string) => void;
}

const SteamAIContext = createContext<SteamAIContextValue | null>(null);

export interface SteamAIProviderProps {
  options: AIClientOptions;
  children: React.ReactNode;
}

export function SteamAIProvider({ options, children }: SteamAIProviderProps) {
  const [models, setModels] = useState<AIModelConfig[]>(options.models ?? []);

  const clientOptions: AIClientOptions = useMemo(() => ({
    ...options,
    models,
  }), [options, models]);

  const client = useMemo(() => new AIClient(clientOptions), [clientOptions]);

  const updateModels = useCallback((newModels: AIModelConfig[]) => {
    setModels(newModels);
    client.setModels(newModels);
  }, [client]);

  const setDefaultModel = useCallback((modelId: string) => {
    client.setDefaultModel(modelId);
  }, [client]);

  const value: SteamAIContextValue = useMemo(() => ({
    client,
    models,
    updateModels,
    setDefaultModel,
  }), [client, models, updateModels, setDefaultModel]);

  return (
    <SteamAIContext.Provider value={value}>
      {children}
    </SteamAIContext.Provider>
  );
}

export function useSteamAI(): SteamAIContextValue {
  const ctx = useContext(SteamAIContext);
  if (!ctx) {
    throw new Error('useSteamAI must be used within a SteamAIProvider');
  }
  return ctx;
}
