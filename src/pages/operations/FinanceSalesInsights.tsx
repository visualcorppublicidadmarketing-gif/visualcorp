import { FinancialReportButton } from '../../components/FinancialReportDocument';
import React, { useMemo, useState } from 'react';
import { Banknote, BriefcaseBusiness, ChartNoAxesCombined, Clock3, Package, Star, TrendingUp } from 'lucide-react';
import { netSaleAmount } from './financeSales';
import { computeFinanceRankings, type RankingDirection, type RankingMetric } from './financeRankingsModel';
import './finance-sales-insights.css';

const TIME_ZONE = 'America/Guayaquil';
const money = (value: number) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' }).format(value || 0);
const localDate = (value: string | Date) => new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(value));
const localHour = (value: string) => Number(new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE, hour: '2-digit', hourCycle: 'h23',
}).format(new Date(value)));
const localWeekday = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const monthDays = (month: string) => {
  const [year, monthNumber] = month.split('-').map(Number);
  return new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
};
const mondayOf = (date: string) => {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() - ((parsed.getUTCDay() + 6) % 7));
  return parsed.toISOString().slice(0, 10);
};
const addDays = (date: string, days: number) => {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
};
const shortDate = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('es-EC', { timeZone: TIME_ZONE, day: 'numeric', month: 'short' });

const WEEKDAYS = [
  { id: 1, label: 'Lunes' }, { id: 2, label: 'Martes' }, { id: 3, label: 'Miércoles' },
  { id: 4, label: 'Jueves' }, { id: 5, label: 'Viernes' }, { id: 6, label: 'Sábado' }, { id: 0, label: 'Domingo' },
];

type Props = {
  today: string;
  month: string;
  monthSales: any[];
  currentWeekSales: any[];
  returnsBySale: Map<string, { returnedValue?: number }>;
  saleReturns: any[];
  saleReturnsError: string;
  saleLinesError: string;
  saleLineCostSnapshots: any[];
  saleLineCostsError: string;
  canViewProductMargins: boolean;
  jobs?: any[];
};

export function FinanceSalesInsights({ today, month, monthSales, currentWeekSales, returnsBySale, saleReturns, saleReturnsError, saleLinesError, saleLineCostSnapshots, saleLineCostsError, canViewProductMargins, jobs = [] }: Props) {
  const [productSort, setProductSort] = useState<'quantity' | 'revenue' | 'margin'>('quantity');
  const [rankingMetric, setRankingMetric] = useState<RankingMetric>('revenue');
  const [rankingDirection, setRankingDirection] = useState<RankingDirection>('top');
  const [rankingPeriod, setRankingPeriod] = useState<'month' | 'week'>('month');
  const insights = useMemo(() => {
    const daily = Array.from({ length: monthDays(month) }, (_, index) => {
      const date = `${month}-${String(index + 1).padStart(2, '0')}`;
      return { date, amount: 0, count: 0 };
    });
    const weekdayTotals = new Map(WEEKDAYS.map((day) => [day.id, { ...day, amount: 0, count: 0 }]));
    const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, amount: 0, count: 0 }));
    const lineRevenue = new Map<string, { label: string; sku: string; amount: number; units: number; sales: Set<string>; marginAmount: number; marginRevenue: number; marginLines: number; missingMarginLines: number }>();

    monthSales.forEach((sale) => {
      const date = localDate(sale.created_at);
      const amount = netSaleAmount(sale, returnsBySale);
      const day = daily[Number(date.slice(-2)) - 1];
      if (day) { day.amount += amount; day.count += 1; }
      const weekday = weekdayTotals.get(localWeekday(date));
      if (weekday) { weekday.amount += amount; weekday.count += 1; }
      const hourIndex = localHour(sale.created_at);
      if (hourly[hourIndex]) { hourly[hourIndex].amount += amount; hourly[hourIndex].count += 1; }

      const subtotal = Number(sale.subtotal || 0);
      const discountRate = subtotal > 0 ? Math.min(1, Number(sale.discount_total || 0) / subtotal) : 0;
      (sale.sale_lines || []).forEach((line) => {
        if (!line.catalog_product_id && !line.variant_id && !line.sku_snapshot) return;
        const key = line.catalog_product_id || line.variant_id || line.sku_snapshot || line.description_snapshot || line.id;
        if (!key) return;
        const item = lineRevenue.get(key) || {
          label: line.description_snapshot || 'Producto sin descripción',
          sku: line.sku_snapshot || '', amount: 0, units: 0, sales: new Set<string>(), marginAmount: 0, marginRevenue: 0, marginLines: 0, missingMarginLines: 0,
        };
        item.amount += Number(line.line_total || 0) * (1 - discountRate);
        item.units += Number(line.quantity || 0);
        item.sales.add(String(sale.id));
        lineRevenue.set(key, item);
      });
    });

    const returnsBySaleLine = new Map<string, number>();
    const returnedUnitsBySaleLine = new Map<string, number>();
    const restockedUnitsBySaleLine = new Map<string, number>();
    saleReturns.forEach((saleReturn) => {
      if (saleReturn.kind === 'cancellation') return;
      (saleReturn.sale_return_lines || []).forEach((returnLine) => {
        const saleLine = Array.isArray(returnLine.sale_lines) ? returnLine.sale_lines[0] : returnLine.sale_lines;
        if (!saleLine?.id) return;
        returnsBySaleLine.set(saleLine.id, (returnsBySaleLine.get(saleLine.id) || 0) + Number(returnLine.quantity || 0) * Number(saleLine.unit_price || 0));
        returnedUnitsBySaleLine.set(saleLine.id, (returnedUnitsBySaleLine.get(saleLine.id) || 0) + Number(returnLine.quantity || 0));
        if (returnLine.disposition === 'restock') restockedUnitsBySaleLine.set(saleLine.id, (restockedUnitsBySaleLine.get(saleLine.id) || 0) + Number(returnLine.quantity || 0));
      });
    });
    if (!saleReturnsError) {
      monthSales.forEach((sale) => {
        const subtotal = Number(sale.subtotal || 0);
        const discountRate = subtotal > 0 ? Math.min(1, Number(sale.discount_total || 0) / subtotal) : 0;
        (sale.sale_lines || []).forEach((line) => {
          if (!line.catalog_product_id && !line.variant_id && !line.sku_snapshot) return;
          const key = line.catalog_product_id || line.variant_id || line.sku_snapshot || line.description_snapshot || line.id;
          const item = key ? lineRevenue.get(key) : undefined;
          if (item && line.id) {
            item.amount -= (returnsBySaleLine.get(line.id) || 0) * (1 - discountRate);
            item.units -= returnedUnitsBySaleLine.get(line.id) || 0;
          }
        });
      });
    }

    const costByLine = new Map(saleLineCostSnapshots.map((snapshot) => [snapshot.sale_line_id, snapshot]));
    const marginCoverage = { total: 0, covered: 0 };
    const canCalculateMargins = canViewProductMargins && !saleLinesError && !saleLineCostsError && !saleReturnsError;
    if (canCalculateMargins) {
      monthSales.forEach((sale) => {
        const subtotal = Number(sale.subtotal || 0);
        const discountRate = subtotal > 0 ? Math.min(1, Math.max(0, Number(sale.discount_total || 0) / subtotal)) : 0;
        (sale.sale_lines || []).forEach((line) => {
          const fulfilled = Number(line.fulfilled_quantity || 0);
          if (fulfilled <= 0) return;
          const key = line.catalog_product_id || line.variant_id || line.sku_snapshot || line.description_snapshot || line.id;
          const item = lineRevenue.get(key);
          if (!item) return;
          marginCoverage.total += 1;
          const snapshot = costByLine.get(line.id);
          if (!snapshot || snapshot.source_kind !== 'inventory_cost' || snapshot.unit_cost_snapshot == null || snapshot.cost_total_snapshot == null) {
            item.missingMarginLines += 1;
            return;
          }
          marginCoverage.covered += 1;
          const returned = Math.min(fulfilled, returnedUnitsBySaleLine.get(line.id) || 0);
          const restocked = Math.min(fulfilled, restockedUnitsBySaleLine.get(line.id) || 0);
          const netFulfilled = Math.max(0, fulfilled - returned);
          const netRevenue = netFulfilled * Number(line.unit_price || 0) * (1 - discountRate);
          const netCost = Math.max(0, Number(snapshot.cost_total_snapshot) - Math.round(restocked * Number(snapshot.unit_cost_snapshot) * 100) / 100);
          item.marginAmount += netRevenue - netCost;
          item.marginRevenue += netRevenue;
          item.marginLines += 1;
        });
      });
    }

    const weekStart = mondayOf(today);
    const weekEnd = addDays(weekStart, 6);
    const week = currentWeekSales.filter((sale) => {
      const date = localDate(sale.created_at);
      return date >= weekStart && date <= weekEnd;
    });
    const weekTotal = week.reduce((sum, sale) => sum + netSaleAmount(sale, returnsBySale), 0);
    const weekDaily = Array.from({ length: 7 }, (_, index) => {
      const date = addDays(weekStart, index);
      const matching = week.filter((sale) => localDate(sale.created_at) === date);
      return { date, amount: matching.reduce((sum, sale) => sum + netSaleAmount(sale, returnsBySale), 0), count: matching.length };
    });
    const currentWeekDay = month === today.slice(0, 7)
      ? WEEKDAYS.find((day) => day.id === localWeekday(today))
      : undefined;
    const weekdayRows = WEEKDAYS.map((day) => weekdayTotals.get(day.id)!);
    const topHour = hourly.filter((item) => item.count).sort((a, b) => b.amount - a.amount)[0];
    const products = [...lineRevenue.values()].map((item) => ({
      ...item,
      amount: Math.max(0, item.amount),
      units: Math.max(0, item.units),
      salesCount: item.sales.size,
      margin: item.marginLines > 0 && item.missingMarginLines === 0 ? item.marginAmount : null,
      marginRate: item.marginLines > 0 && item.missingMarginLines === 0 && item.marginRevenue > 0 ? item.marginAmount / item.marginRevenue : null,
    }))
      .sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label, 'es'));
    return {
      daily, weekdayRows, hourly, products, week, weekTotal, weekDaily, weekStart, weekEnd,
      currentWeekDay, topHour, maxDaily: Math.max(1, ...daily.map((item) => item.amount)),
      maxWeek: Math.max(1, ...weekDaily.map((item) => item.amount)),
      maxWeekday: Math.max(1, ...weekdayRows.map((item) => item.amount)),
      maxHour: Math.max(1, ...hourly.map((item) => item.amount)), marginCoverage, canCalculateMargins,
    };
  }, [today, month, monthSales, currentWeekSales, returnsBySale, saleReturns, saleReturnsError, saleLinesError, saleLineCostSnapshots, saleLineCostsError, canViewProductMargins]);
  const rankedProducts = useMemo(() => [...insights.products]
    .filter((item) => productSort !== 'margin' || item.margin !== null)
    .sort((left, right) => productSort === 'quantity'
      ? right.units - left.units || right.amount - left.amount
      : productSort === 'margin'
        ? Number(right.margin) - Number(left.margin) || right.units - left.units
        : right.amount - left.amount || right.units - left.units), [insights.products, productSort]);

  const rankings = useMemo(() => computeFinanceRankings({
    sales: rankingPeriod === 'week' ? currentWeekSales : monthSales,
    saleReturns,
    saleLineCostSnapshots,
    jobs,
    metric: rankingMetric,
    direction: rankingDirection,
    canViewProductMargins: canViewProductMargins && !saleLinesError && !saleLineCostsError && !saleReturnsError,
    limit: 10,
  }), [rankingPeriod, currentWeekSales, monthSales, saleReturns, saleLineCostSnapshots, jobs, rankingMetric, rankingDirection, canViewProductMargins, saleLinesError, saleLineCostsError, saleReturnsError]);
  const maxRankingValue = useMemo(() => {
    if (!rankings.items.length) return 1;
    return Math.max(1, ...rankings.items.map((item) => {
      if (rankingMetric === 'units') return item.units;
      if (rankingMetric === 'margin') return Math.abs(item.marginCents ?? 0);
      return item.netRevenueCents;
    }));
  }, [rankings.items, rankingMetric]);

  return <section className="panel finance-sales-insights" aria-labelledby="finance-sales-insights-title">
    <div className="panel-heading">
      <div><span className="eyebrow">VENTAS · TENDENCIAS DEL POS</span><h2 id="finance-sales-insights-title">Ritmo de ventas</h2>
        <p>{saleReturnsError ? 'Ventas confirmadas brutas, por fecha local, sucursal y asesora. No son utilidad ni pagos recibidos.' : 'Ventas confirmadas netas de artículos devueltos, por fecha local, sucursal y asesora. No son utilidad ni pagos recibidos.'}</p></div>
      <FinancialReportButton label="Ver reporte de tendencias" buildReport={()=>({
        title:'Tendencias de ventas',code:month,
        facts:[{label:'Periodo',value:month},{label:'Semana actual',value:shortDate(insights.weekStart)+' – '+shortDate(insights.weekEnd)},{label:'Ventas de la semana',value:money(insights.weekTotal)},{label:'Número de ventas de la semana',value:insights.week.length}],
        tables:[
          {title:'Ventas por día de la semana actual',columns:['Fecha','Importe','Ventas'],rows:insights.weekDaily.map(day=>[day.date,money(day.amount),day.count])},
          {title:'Ventas diarias del mes',columns:['Fecha','Importe','Ventas'],rows:insights.daily.map(day=>[day.date,money(day.amount),day.count])},
          {title:'Patrón por día',columns:['Día','Importe','Ventas'],rows:insights.weekdayRows.map(day=>[day.label,money(day.amount),day.count])},
          {title:'Patrón por hora',columns:['Hora','Importe','Ventas'],rows:insights.hourly.map(hour=>[String(hour.hour).padStart(2,'0')+':00',money(hour.amount),hour.count])},
          ...(!saleLinesError&&!saleReturnsError&&!(productSort==='margin'&&(!insights.canCalculateMargins||saleLineCostsError))?[{title:'Productos vendidos',columns:['Producto','SKU','Ventas','Cantidad','Facturación neta',...(canViewProductMargins&&productSort==='margin'?['Margen bruto','Margen %']:[])],rows:rankedProducts.map(item=>[item.label,item.sku,item.salesCount,item.units,money(item.amount),...(canViewProductMargins&&productSort==='margin'?[item.margin==null?'—':money(item.margin),item.marginRate==null?'—':(item.marginRate*100).toFixed(1)+'%']:[])])}]:[]),
        ],
        notes:[saleReturnsError?'Las ventas son brutas por error de carga de devoluciones.':'Las ventas descuentan artículos devueltos según su fecha original.',saleLinesError?'Ranking de productos no disponible por error de líneas de venta.':'',productSort==='margin'?'Margen disponible únicamente para líneas con costo real completo; excluye costos indirectos.':''],
      })}/>
    </div>
    {saleReturnsError && <p className="finance-sales-empty" role="alert">No se pudieron cargar las devoluciones; estas tendencias muestran ventas brutas y no descuentan artículos devueltos.</p>}
    <div className="finance-sales-week">
      <div className="finance-sales-week-header"><div><span className="eyebrow">SEMANA ACTUAL · LUNES A DOMINGO</span><h3>{shortDate(insights.weekStart)} – {shortDate(insights.weekEnd)}</h3></div><b>{money(insights.weekTotal)}</b></div>
      <div className="finance-sales-week-days" role="list" aria-label="Ventas confirmadas de la semana actual">
        {insights.weekDaily.map((day) => <div className={day.date === today ? 'is-today' : ''} key={day.date} role="listitem" aria-current={day.date === today ? 'date' : undefined}>
          <span>{new Date(`${day.date}T12:00:00Z`).toLocaleDateString('es-EC', { timeZone: TIME_ZONE, weekday: 'short' })}</span><b>{money(day.amount)}</b><small>{day.count} ventas</small>
        </div>)}
      </div>
      <p className="finance-sales-note">{insights.week.length ? `${insights.week.length} ventas confirmadas · promedio ${saleReturnsError ? 'bruto' : 'neto'} ${money(insights.weekTotal / insights.week.length)} por venta.` : 'Sin ventas confirmadas esta semana para estos filtros.'} Los artículos devueltos se descuentan de la fecha original de venta cuando la carga está disponible.</p>
    </div>
    <div className="finance-sales-grid">
      <article className="finance-sales-card">
        <div className="finance-sales-card-heading"><ChartNoAxesCombined size={16} aria-hidden="true"/><h3>Ventas diarias · {month}</h3></div>
        <div className="finance-sales-daily" role="list" aria-label={`Ventas por día de ${month}`}>
          {insights.daily.map((day) => <div className="finance-sales-day" key={day.date} role="listitem" aria-label={`${day.date}: ${money(day.amount)}, ${day.count} ventas`} title={`${day.date}: ${money(day.amount)}, ${day.count} ventas`}>
            <i aria-hidden="true" style={{ height: `${day.amount ? Math.max(5, day.amount / insights.maxDaily * 72) : 2}px` }} />
            <span>{Number(day.date.slice(-2))}</span>
          </div>)}
        </div>
        <p className="finance-sales-note">{saleReturnsError ? 'Cada barra muestra ventas brutas porque no se pudieron cargar las devoluciones.' : 'Cada barra muestra ventas netas por fecha original; las devoluciones descuentan sus artículos de la venta asociada.'} Los días sin venta quedan en cero.</p>
      </article>
      <article className="finance-sales-card">
        <div className="finance-sales-card-heading"><Clock3 size={16} aria-hidden="true"/><h3>Patrón por día y hora · {month}</h3></div>
        {insights.weekdayRows.some((item) => item.count) ? <div className="finance-sales-weekday-list" role="list" aria-label={`Ventas por día de la semana en ${month}`}>
          {insights.weekdayRows.map((item) => <div className={item.id === insights.currentWeekDay?.id ? 'is-current-day' : ''} key={item.id} role="listitem" aria-label={`${item.label}${item.id === insights.currentWeekDay?.id ? ', hoy' : ''}: ${money(item.amount)}, ${item.count} ventas`}>
            <span>{item.label}</span><i aria-hidden="true"><b style={{ width: `${item.amount / insights.maxWeekday * 100}%` }} /></i><strong>{money(item.amount)}</strong><small>{item.count}</small>
          </div>)}
        </div> : <p className="finance-sales-empty">Sin ventas confirmadas en este mes.</p>}
        <div className="finance-sales-hour-summary"><b>Hora de mayor venta</b><span>{insights.topHour ? `${String(insights.topHour.hour).padStart(2, '0')}:00–${String(insights.topHour.hour + 1).padStart(2, '0')}:00 · ${money(insights.topHour.amount)}` : 'Sin datos horarios'}</span></div>
        {insights.topHour && <div className="finance-sales-hours" role="list" aria-label={`Importe ${saleReturnsError ? 'bruto' : 'neto'} de ventas por hora del día`}>
          {insights.hourly.map((item) => <i key={item.hour} role="listitem" aria-label={`${String(item.hour).padStart(2, '0')}:00–${String(item.hour + 1).padStart(2, '0')}:00: ${money(item.amount)}, ${item.count} ventas`} title={`${String(item.hour).padStart(2, '0')}:00 · ${money(item.amount)} · ${item.count} ventas`} style={{ height: `${item.amount ? Math.max(4, item.amount / insights.maxHour * 40) : 2}px` }} />)}
        </div>}
      </article>
      <article className="finance-sales-card finance-sales-products">
        <div className="finance-sales-card-heading"><Package size={16} aria-hidden="true"/><h3>Top 1–10 y Estrellas</h3></div>
        <div className="finance-sales-ranking-controls" aria-label="Controles del ranking">
          <div className="finance-sales-product-ranks" role="group" aria-label="Criterio del ranking">
            <button type="button" className={rankingMetric === 'units' ? 'active' : ''} aria-pressed={rankingMetric === 'units'} onClick={() => { setRankingMetric('units'); setProductSort('quantity'); }}><Package size={14} aria-hidden="true"/> Unidades</button>
            <button type="button" className={rankingMetric === 'revenue' ? 'active' : ''} aria-pressed={rankingMetric === 'revenue'} onClick={() => { setRankingMetric('revenue'); setProductSort('revenue'); }}><Banknote size={14} aria-hidden="true"/> Ingresos netos</button>
            <button type="button" className={rankingMetric === 'jobsRevenue' ? 'active' : ''} aria-pressed={rankingMetric === 'jobsRevenue'} onClick={() => setRankingMetric('jobsRevenue')}><BriefcaseBusiness size={14} aria-hidden="true"/> Trabajos</button>
            {canViewProductMargins && <button type="button" className={rankingMetric === 'margin' ? 'active' : ''} aria-pressed={rankingMetric === 'margin'} onClick={() => { setRankingMetric('margin'); setProductSort('margin'); }}><TrendingUp size={14} aria-hidden="true"/> Margen bruto</button>}
          </div>
          <div className="finance-sales-product-ranks" role="group" aria-label="Orden y periodo">
            <button type="button" className={rankingDirection === 'top' ? 'active' : ''} aria-pressed={rankingDirection === 'top'} onClick={() => setRankingDirection('top')}>Top 1–10</button>
            <button type="button" className={rankingDirection === 'lowest' ? 'active' : ''} aria-pressed={rankingDirection === 'lowest'} onClick={() => setRankingDirection('lowest')}>Menor ingreso</button>
            <button type="button" className={rankingPeriod === 'month' ? 'active' : ''} aria-pressed={rankingPeriod === 'month'} onClick={() => setRankingPeriod('month')}>Mes</button>
            <button type="button" className={rankingPeriod === 'week' ? 'active' : ''} aria-pressed={rankingPeriod === 'week'} onClick={() => setRankingPeriod('week')}>Semana</button>
          </div>
        </div>
        {saleLinesError ? <p className="finance-sales-empty" role="status">No se puede generar el ranking porque falló la carga de líneas de venta.</p> : saleReturnsError ? <p className="finance-sales-empty" role="status">No se puede ajustar el ranking por devoluciones porque falló la carga.</p> : rankingMetric === 'margin' && saleLineCostsError ? <p className="finance-sales-empty" role="status">No se pudo cargar el costo real de las líneas: {saleLineCostsError}</p> : rankingMetric === 'margin' && !insights.canCalculateMargins ? <p className="finance-sales-empty" role="status">El margen requiere permiso de costos, devoluciones y líneas cargadas correctamente.</p> : rankingMetric === 'margin' && !rankings.items.length ? <p className="finance-sales-empty" role="status">No hay líneas entregadas con costo real completo para calcular el margen de este periodo.</p> : rankingMetric === 'jobsRevenue' && !jobs.length ? <p className="finance-sales-empty" role="status">No hay trabajos vinculados a líneas de venta en este periodo.</p> : rankings.items.length ? <ol className="finance-sales-ranking-list">
          {rankings.items.map((item) => {
            const rawVal = rankingMetric === 'units' ? item.units : rankingMetric === 'margin' ? Math.abs(item.marginCents ?? 0) : item.netRevenueCents;
            const barRatio = Math.max(0.03, Math.min(1, rawVal / maxRankingValue));
            return (
              <li key={item.key} className={item.isStar ? 'is-star' : ''}>
                <span className="finance-sales-rank-badge">
                  <span>Top {item.rank}</span>
                  {item.isStar && <Star size={14} strokeWidth={1.75} className="finance-sales-star-icon" aria-label="Estrella" />}
                </span>
                <span className="finance-sales-product-name">
                  <b>{item.label}</b>
                  <small>
                    {item.sku ? `${item.sku} · ` : ''}{item.subtitle}
                    {item.isLowestRevenue ? ' · Menor ingreso' : ''}
                    {item.negativeMargin ? ' · Margen negativo' : ''}
                    {rankingMetric === 'jobsRevenue' && item.missingCost && canViewProductMargins ? ' · Sin dato de costo' : ''}
                  </small>
                  <i className="finance-sales-rank-bar" aria-hidden="true">
                    <b style={{ transform: `scaleX(${barRatio})` }} />
                  </i>
                </span>
                <span className="finance-sales-product-units">{item.units.toLocaleString('es-EC')} cant.</span>
                <strong>
                  {rankingMetric === 'margin' ? (
                    <>
                      {money((item.marginCents ?? 0) / 100)}
                      <small>{item.marginRate === null ? 'Margen % n/d' : `${new Intl.NumberFormat('es-EC', { style: 'percent', maximumFractionDigits: 1 }).format(item.marginRate)} sobre venta neta`}</small>
                    </>
                  ) : money(item.netRevenueCents / 100)}
                </strong>
              </li>
            );
          })}
        </ol> : <p className="finance-sales-empty">No hay actividad confirmada para este criterio y periodo.</p>}
        <p className="finance-sales-note">
          {rankingMetric === 'margin'
            ? `Margen bruto en líneas entregadas con costo real completo, menos devoluciones. Cobertura: ${rankings.marginCoverage.total ? `${rankings.marginCoverage.covered} de ${rankings.marginCoverage.total} líneas (${Math.round(rankings.marginCoverage.covered / rankings.marginCoverage.total * 100)}%)` : 'sin dato de costo en este periodo'}.`
            : rankingMetric === 'jobsRevenue'
              ? 'Cada trabajo se asocia una sola vez a su línea de venta para no duplicar ingresos por lotes o etapas.'
              : 'Estrella marca los tres primeros del criterio y periodo seleccionados. Recálculo dinámico con desempate estable; sucursal y asesora siguen los filtros activos.'}
        </p>
      </article>
    </div>
  </section>;
}
