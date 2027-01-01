import { useRef, useState, useCallback } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@radix-ui/react-tabs';
import { ScrollReveal } from '@/components/animations';
import { Wallet, ShoppingCart, Gamepad2, FileUp, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';
import { SpendingOverview } from './SpendingOverview';
import { InGamePurchase } from './InGamePurchase';
import { MarketTransactions } from './MarketTransactions';
import { useTransactionStore } from '@/store';
import { parseTransactionData, parseLicenseData } from '@steam/data-core';
import type { UnifiedTransaction } from '@steam/data-core';

const tabs = [
  { value: 'overview', label: '消费概览', icon: Wallet, description: '消费统计与趋势' },
  { value: 'in-game', label: '内购与送礼', icon: Gamepad2, description: '游戏内消费分析' },
  { value: 'market', label: '社区市场交易', icon: ShoppingCart, description: '市场交易分析' },
] as const;

export default function SpendingPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importState, setImportState] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [importMsg, setImportMsg] = useState('');
  const { importTransactions, importLicenses } = useTransactionStore();

  const handleImport = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setImportState('loading');
    let totalImported = 0;
    const errors: string[] = [];

    for (const file of Array.from(files)) {
      try {
        const content = await file.text();
        const isJSON = file.name.endsWith('.json');

        if (isJSON) {
          // JSON: 尝试交易解析
          const txResult = parseTransactionData(content, file.name);
          if (txResult.success && txResult.data.length > 0) {
            await importTransactions(txResult.data as UnifiedTransaction[], 'import');
            totalImported += txResult.data.length;
          }

          // 尝试许可解析
          const licResult = parseLicenseData(content, file.name);
          if (licResult.success && licResult.data.length > 0) {
            await importLicenses(licResult.data as any[], 'import');
          }

          if (!txResult.success && !licResult.success) {
            errors.push(`${file.name}: 无法识别的数据格式`);
          }
        } else {
          // CSV: 尝试交易解析
          const txResult = parseTransactionData(content, file.name);
          if (txResult.success && txResult.data.length > 0) {
            await importTransactions(txResult.data as UnifiedTransaction[], 'import');
            totalImported += txResult.data.length;
          } else {
            errors.push(`${file.name}: 无法解析`);
          }
        }
      } catch (err) {
        errors.push(`${file.name}: ${err instanceof Error ? err.message : '解析异常'}`);
      }
    }

    if (totalImported > 0) {
      setImportState('success');
      setImportMsg(`成功导入 ${totalImported} 条记录`);
    } else {
      setImportState('error');
      setImportMsg(errors.length > 0 ? errors.join('; ') : '未解析到有效数据');
    }

    // 重置 input
    if (fileInputRef.current) fileInputRef.current.value = '';

    setTimeout(() => {
      setImportState('idle');
      setImportMsg('');
    }, 4000);
  }, [importTransactions, importLicenses]);
  return (
    <div className="space-y-6">
      <ScrollReveal>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-amber">
              <Wallet size={20} className="text-white" />
            </div>
            <div>
              <h1 className="text-3xl font-bold tracking-tight">消费分析</h1>
              <p className="mt-0.5 text-sm text-muted-foreground">
                Steam 消费记录分析、内购统计与社区市场交易追踪
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {importMsg && (
              <span className={`flex items-center gap-1 text-xs ${importState === 'success' ? 'text-success' : 'text-danger'}`}>
                {importState === 'success' ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
                {importMsg}
              </span>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.csv"
              multiple
              className="hidden"
              onChange={handleImport}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={importState === 'loading'}
              className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium transition-colors hover:bg-accent disabled:opacity-50"
            >
              {importState === 'loading' ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <FileUp size={16} />
              )}
              导入数据
            </button>
          </div>
        </div>
      </ScrollReveal>

      <Tabs defaultValue="overview" className="space-y-6">
        <ScrollReveal delay={0.1}>
          <TabsList className="flex rounded-xl border border-border bg-card p-1">
            {tabs.map((tab) => (
              <TabsTrigger
                key={tab.value}
                value={tab.value}
                className="flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <tab.icon size={16} />
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </ScrollReveal>

        <TabsContent value="overview">
          <SpendingOverview />
        </TabsContent>

        <TabsContent value="in-game">
          <InGamePurchase />
        </TabsContent>

        <TabsContent value="market">
          <MarketTransactions />
        </TabsContent>
      </Tabs>
    </div>
  );
}
