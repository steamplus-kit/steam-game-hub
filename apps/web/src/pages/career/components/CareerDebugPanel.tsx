import React, { useState, useEffect } from 'react';
import { careerService } from '@/services/career-service';
import { isTauri } from '@/lib/tauri';
import { Button } from '@/components/ui/button';
import { 
  Terminal, Trash2, Download, BarChart3, X 
} from 'lucide-react';

export const CareerDebugPanel: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.key === 'D') {
        setVisible(prev => !prev);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (!visible || !isTauri()) return null;

  const handleClear = async () => {
    if (confirm('确定要清空所有生涯事件吗？此操作不可撤销（原始交易/游玩数据不受影响）。')) {
      await careerService.clear();
      alert('生涯数据已清空');
      window.location.reload();
    }
  };

  const handleExport = async () => {
    try {
      const events = await careerService.listEvents({ limit: 10000, offset: 0 });
      const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `career-events-${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert('导出失败');
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 p-6 bg-card border shadow-2xl rounded-2xl w-80 animate-in slide-in-from-bottom-4">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Terminal size={16} className="text-primary" />
          生涯报告调试面板
        </div>
        <button onClick={() => setVisible(false)} className="text-muted-foreground hover:text-foreground">
          <X size={16} />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2">
        <Button variant="outline" size="sm" className="justify-start gap-2" onClick={handleExport}>
          <Download size={14} /> 导出全量 JSON
        </Button>
        <Button variant="outline" size="sm" className="justify-start gap-2 text-rose-500 hover:text-rose-600" onClick={handleClear}>
          <Trash2 size={14} /> 清空 SQLite 数据
        </Button>
        <Button variant="outline" size="sm" className="justify-start gap-2" onClick={async () => {
          const stats = await careerService.getStats();
          console.log('[Career Stats]', stats);
        }}>
          <BarChart3 size={14} /> 控制台打印统计
        </Button>
      </div>

      <div className="mt-4 pt-4 border-t text-[10px] text-muted-foreground">
        提示：Ctrl + Shift + D 切换面板
      </div>
    </div>
  );
};
