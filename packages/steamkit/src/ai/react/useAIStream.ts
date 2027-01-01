import { useState, useCallback, useRef } from 'react';
import { useSteamAI } from './SteamAIProvider.js';
import type { ProviderStreamChunk } from '../providers/types.js';

export interface UseAIStreamResult {
  generateStream: (prompt: string, options?: {
    systemInstruction?: string;
    temperature?: number;
    maxTokens?: number;
  }) => Promise<string>;
  text: string;
  reasoning: string;
  isStreaming: boolean;
  isDone: boolean;
  error: Error | null;
  abort: () => void;
  reset: () => void;
}

export function useAIStream(): UseAIStreamResult {
  const { client } = useSteamAI();
  const [text, setText] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const generateStream = useCallback(async (
    prompt: string,
    options?: { systemInstruction?: string; temperature?: number; maxTokens?: number }
  ): Promise<string> => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsStreaming(true);
    setIsDone(false);
    setError(null);
    setText('');
    setReasoning('');

    let fullText = '';

    try {
      const generator = client.generateStream(prompt, {
        ...options,
        signal: controller.signal,
        onReasoning: (chunk) => {
          if (!controller.signal.aborted) {
            setReasoning(prev => prev + chunk);
          }
        },
      });

      let result = await generator.next();
      while (!result.done) {
        const chunk = result.value as ProviderStreamChunk;
        if (chunk.type === 'content' && chunk.text && !controller.signal.aborted) {
          fullText += chunk.text;
          setText(fullText);
        }
        result = await generator.next();
      }

      if (!controller.signal.aborted) {
        setIsDone(true);
      }
      return fullText;
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (!controller.signal.aborted) {
        setError(error);
      }
      throw error;
    } finally {
      if (!controller.signal.aborted) {
        setIsStreaming(false);
      }
    }
  }, [client]);

  const abort = useCallback(() => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
  }, []);

  const reset = useCallback(() => {
    abortControllerRef.current?.abort();
    setText('');
    setReasoning('');
    setIsStreaming(false);
    setIsDone(false);
    setError(null);
  }, []);

  return { generateStream, text, reasoning, isStreaming, isDone, error, abort, reset };
}
