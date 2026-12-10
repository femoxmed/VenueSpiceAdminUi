import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Download, FileSpreadsheet, RefreshCw } from 'lucide-react';
import { PageHeader } from '@/components/shared/page-header';
import { useEvents, useOrganizations } from '@/features/ticketing/hooks';
import { analyticsApi, type TaxReportFilters } from '@/features/analytics/api';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const money = (value: unknown, currency: string) => {
  if (value == null) return 'Unknown';
  const amount = Number(value || 0);
  const code = String(currency || '').toUpperCase();
  if (/^[A-Z]{3}$/.test(code)) {
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: code }).format(amount);
    } catch { /* Fall back to the currency code and amount. */ }
  }
  return `${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${code || '—'}`;
};

const metrics = [
  ['Sales subtotal', 'salesSubtotal'],
  ['Tax collected', 'taxCollected'],
  ['Tax refunded (known)', 'taxRefunded'],
  ['Net tax obligation', 'netTaxObligation'],
] as const;

export default function TaxPage() {
  const now = new Date();
  const [start, setStart] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [end, setEnd] = useState(iso(now));
  const [organizationId, setOrganizationId] = useState('');
  const [eventId, setEventId] = useState('');
  const [state, setState] = useState('');
  const [scope, setScope] = useState<TaxReportFilters['scope']>('all');
  const { data: organizations = [] } = useOrganizations();
  const { data: events = [] } = useEvents(organizationId || undefined);
  const filters = { start, end, organizationId: organizationId || undefined, eventId: eventId || undefined, state: state || undefined, scope };
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['tax-report', filters], queryFn: () => analyticsApi.tax(filters), enabled: Boolean(start && end) });
  const download = async (format: 'csv' | 'xlsx') => {
    const blob = await analyticsApi.taxExport(filters, format);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tax-${start}-${end}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const incomplete = Boolean(data?.rows?.some((row: any) => row.refundTaxIncomplete));

  return <div className="space-y-6">
    <PageHeader title="Tax reports" description="Review sales subtotals and tax collected/refunded, grouped by currency and paid date." />
    <div className="rounded-xl border bg-white p-4">
      <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
        <label className="text-sm">From<input type="date" className="mt-1 w-full rounded border p-2" value={start} onChange={e => setStart(e.target.value)} /></label>
        <label className="text-sm">To<input type="date" className="mt-1 w-full rounded border p-2" value={end} onChange={e => setEnd(e.target.value)} /></label>
        <label className="text-sm">Organizer<select className="mt-1 w-full rounded border p-2" value={organizationId} onChange={e => { setOrganizationId(e.target.value); setEventId(''); }}><option value="">All organizers</option>{organizations.map((o: any) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className="text-sm">Event<select className="mt-1 w-full rounded border p-2" value={eventId} onChange={e => setEventId(e.target.value)}><option value="">All events</option>{events.map((e: any) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
        <label className="text-sm">State<input className="mt-1 w-full rounded border p-2" placeholder="e.g. Texas" value={state} onChange={e => setState(e.target.value)} /></label>
        <label className="text-sm">Tax responsibility<select className="mt-1 w-full rounded border p-2" value={scope} onChange={e => setScope(e.target.value as any)}><option value="all">All tax records</option><option value="venue_spice">Venue Spice-collected</option><option value="organizer">Organizer-collected</option></select></label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button className="rounded border px-3 py-2" onClick={() => void refetch()}><RefreshCw size={15} className="mr-2 inline" />Refresh</button>
        <button className="rounded border px-3 py-2" onClick={() => void download('csv')}><Download size={15} className="mr-2 inline" />Export CSV</button>
        <button className="rounded border px-3 py-2" onClick={() => void download('xlsx')}><FileSpreadsheet size={15} className="mr-2 inline" />Export XLSX</button>
      </div>
    </div>
    {isError && <div className="rounded border border-red-200 bg-red-50 p-4 text-red-700">Unable to load the tax report.</div>}
    {isLoading ? <div className="p-8 text-center">Loading tax report…</div> : data && <>
      {incomplete && <div role="status" className="rounded border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Some completed external refunds have no recorded tax allocation. “Tax refunded (known)” shows recorded amounts only; net tax obligation is marked unknown for affected currencies. Use the Refunds page to record a tax allocation after checking the payment/refund receipt.</div>}
      {data.totals?.length ? data.totals.map((total: any) => <section key={total.currency} className="space-y-3">
        <h2 className="font-semibold">{total.currency} totals</h2>
        <div className="grid gap-4 md:grid-cols-4">{metrics.map(([label, key]) => <div className="rounded-xl border bg-white p-4" key={key}>
          <div className="text-sm text-slate-500">{label}</div>
          <div className="mt-2 text-2xl font-semibold">{money(total[key], total.currency)}</div>
          {key === 'taxRefunded' && total.refundTaxIncomplete && <div className="mt-1 text-xs text-amber-700">Incomplete allocation</div>}
        </div>)}</div>
      </section>) : <p className="rounded border bg-white p-4 text-sm text-slate-600">No paid orders matched this period and filter.</p>}
      <div className="rounded-xl border bg-white p-4">
        <p className="mb-4 text-sm text-slate-600">{data.definition}</p>
        <div className="overflow-auto"><table className="min-w-full text-left text-sm">
          <thead><tr className="border-b">{['Paid date', 'Currency', 'State', 'Collector', 'Event', 'Organizer', 'Sales subtotal', 'Tax collected', 'Tax refunded (known)', 'Refund tax allocation', 'Net obligation'].map(h => <th className="px-3 py-2 font-semibold" key={h}>{h}</th>)}</tr></thead>
          <tbody>{data.rows.map((row: any, index: number) => <tr className="border-b last:border-0" key={`${row.currency}-${row.bucket}-${index}`}>
            <td className="px-3 py-2">{row.bucket}</td><td className="px-3 py-2">{row.currency}</td><td className="px-3 py-2">{row.state}</td><td className="px-3 py-2">{row.collector}</td><td className="px-3 py-2">{row.event_name}</td><td className="px-3 py-2">{row.organization_name}</td>
            <td className="px-3 py-2">{money(row.salesSubtotal, row.currency)}</td><td className="px-3 py-2">{money(row.taxCollected, row.currency)}</td><td className="px-3 py-2">{money(row.taxRefunded, row.currency)}</td>
            <td className="px-3 py-2">{row.refundTaxIncomplete ? 'Incomplete' : 'Complete'}</td><td className="px-3 py-2 font-medium">{money(row.netTaxObligation, row.currency)}</td>
          </tr>)}</tbody>
        </table></div>
      </div>
    </>}
  </div>;
}
