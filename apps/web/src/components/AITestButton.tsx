import { useState } from 'react';
import { Loader2, CheckCircle, XCircle } from 'lucide-react';
import { cn } from '../lib/utils';

interface AITestButtonProps {
  apiKey: string;
  endpoint: string;
  model: string;
  provider: 'openai' | 'gemini';
}

export function AITestButton({ apiKey, endpoint, model, provider }: AITestButtonProps) {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string; responseTime?: number } | null>(null);

  const handleTest = async () => {
    if (!apiKey) {
      setResult({ success: false, message: '请先输入 API Key' });
      return;
    }

    setTesting(true);
    setResult(null);

    try {
      const startTime = Date.now();
      const apiEndpoint = endpoint || (provider === 'gemini' 
        ? 'https://generativelanguage.googleapis.com/v1beta/models' 
        : 'https://api.openai.com/v1');
      const modelName = model || (provider === 'gemini' ? 'gemini-2.0-flash' : 'gpt-4o-mini');

      let success = false;
      let message = '';

      if (provider === 'gemini') {
        const res = await fetch(
          `${apiEndpoint}/${modelName}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: 'Hi' }] }],
              generationConfig: { maxOutputTokens: 10 },
            }),
          }
        );
        success = res.ok;
        message = res.ok ? '连接成功' : `HTTP ${res.status}`;
      } else {
        const res = await fetch(`${apiEndpoint}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: modelName,
            messages: [{ role: 'user', content: 'Hi' }],
            max_tokens: 10,
          }),
        });
        success = res.ok;
        message = res.ok ? '连接成功' : `HTTP ${res.status}`;
      }

      setResult({
        success,
        message,
        responseTime: Date.now() - startTime,
      });
    } catch (e) {
      setResult({
        success: false,
        message: e instanceof Error ? e.message : '连接失败',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-2">
      <button
        onClick={handleTest}
        disabled={testing || !apiKey}
        className={cn(
          'flex items-center gap-2 rounded-lg border px-4 py-2 text-sm transition-colors',
          'border-border bg-background hover:bg-accent disabled:opacity-50'
        )}
      >
        {testing ? (
          <Loader2 size={14} className="animate-spin" />
        ) : result?.success ? (
          <CheckCircle size={14} className="text-green-500" />
        ) : result && !result.success ? (
          <XCircle size={14} className="text-red-500" />
        ) : null}
        {testing ? '测试中...' : '测试连接'}
      </button>

      {result && (
        <div
          className={cn(
            'rounded-lg p-3 text-sm',
            result.success ? 'bg-green-500/10 text-green-600' : 'bg-red-500/10 text-red-600'
          )}
        >
          <p className="font-medium">{result.message}</p>
          {result.responseTime && (
            <p className="text-xs opacity-70">响应时间: {result.responseTime}ms</p>
          )}
        </div>
      )}
    </div>
  );
}
