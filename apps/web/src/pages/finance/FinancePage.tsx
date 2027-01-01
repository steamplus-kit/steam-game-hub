import { SpendingOverview } from './SpendingOverview';
import { LowPriceTracker } from './LowPriceTracker';
import { PublisherAnalysis } from './PublisherAnalysis';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@radix-ui/react-tabs';

export default function FinancePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">财务分析</h1>
        <p className="mt-1 text-sm text-muted-foreground">消费概览、低价追踪与发行商分析</p>
      </div>

      <Tabs defaultValue="spending" className="space-y-6">
        <TabsList className="flex rounded-xl border border-border bg-card p-1">
          <TabsTrigger
            value="spending"
            className="flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            消费概览
          </TabsTrigger>
          <TabsTrigger
            value="low-price"
            className="flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            低价追踪
          </TabsTrigger>
          <TabsTrigger
            value="publisher"
            className="flex-1 rounded-lg px-4 py-2 text-sm font-medium transition-colors data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
          >
            发行商分析
          </TabsTrigger>
        </TabsList>

        <TabsContent value="spending">
          <SpendingOverview />
        </TabsContent>

        <TabsContent value="low-price">
          <LowPriceTracker />
        </TabsContent>

        <TabsContent value="publisher">
          <PublisherAnalysis />
        </TabsContent>
      </Tabs>
    </div>
  );
}
