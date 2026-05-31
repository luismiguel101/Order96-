import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Plus, Trash2, ChevronLeft, DollarSign, Boxes, TrendingUp,
  Ship, FileText, Landmark, Truck, CreditCard,
  Calculator, ChevronDown, ChevronUp, Save
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { Import, ImportItem } from '../types/inventory';

/* ── Palette (reuse Order96 dark theme) ── */
const CREAM  = '#050505';
const INK    = '#F0F0F0';
const SUB    = '#999999';
const LINE   = '#222222';
const PAPER  = '#111111';
const ACCENT = '#D4AF37';
const GREEN  = '#10B981';
const RED    = '#EF4444';

/* ── Helpers ── */
const n = (v: any): number => Number(v) || 0;
const todayISO = () => new Date().toISOString().slice(0, 10);

const emptyImport = (): Partial<Import> => ({
  name: '', date: todayISO(), freight: 0, payment_fee: 0,
  customs_clearance: 0, declared_value: 0, real_value: 0, tax_auto: true,
  tax_amount: 0, local_freight: 0, notes: ''
});

const emptyItem = (import_id: string): Partial<ImportItem> => ({
  import_id, name: '', quantity: 1, unit_cost: 0, sale_price: 0
});

/* ══════════════════════════════════════════════════════════════ */

type Props = {
  fmtMoney: (n: number, currency: 'USD' | 'PEN') => string;
  exchangeRate: number;
};

const InfoTip = ({ text, style }: { text: string; style?: React.CSSProperties }) => (
  <span title={text} style={{ cursor: 'help', color: '#999999', fontSize: 11, ...style }}>ⓘ</span>
);

export default function LandedCostDashboard({ fmtMoney }: Props) {
  /* ── State ── */
  const [imports, setImports]       = useState<Import[]>([]);
  const [active, setActive]         = useState<Import | null>(null);
  const [items, setItems]           = useState<ImportItem[]>([]);
  const [form, setForm]             = useState<Partial<Import>>(emptyImport());
  const [showForm, setShowForm]     = useState(false);
  const [saving, setSaving]         = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  /* ── Load ── */
  const loadImports = useCallback(async () => {
    const { data } = await supabase
      .from('imports').select('*').order('date', { ascending: false });
    setImports(data || []);
  }, []);

  const loadItems = useCallback(async (importId: string) => {
    const { data } = await supabase
      .from('import_items').select('*').eq('import_id', importId).order('created_at');
    setItems(data || []);
  }, []);

  useEffect(() => { loadImports(); }, [loadImports]);
  useEffect(() => { if (active) loadItems(active.id); }, [active, loadItems]);

  /* ── CRUD Imports ── */
  const saveImport = async () => {
    if (!form.name?.trim()) return;
    setSaving(true);
    try {
      if (active) {
        const { data, error } = await supabase
          .from('imports').update(form).eq('id', active.id).select();
        if (error) throw error;
        if (data?.[0]) {
          setActive(data[0]);
          setImports(prev => prev.map(i => i.id === data[0].id ? data[0] : i));
        }
      } else {
        const { data, error } = await supabase
          .from('imports').insert([form]).select();
        if (error) throw error;
        if (data?.[0]) {
          setImports(prev => [data[0], ...prev]);
          setActive(data[0]);
          setForm(data[0]);
          setItems([]);
        }
      }
      setShowForm(false);
    } catch (e) {
      console.error('Error saving import:', e);
      alert('Error al guardar la importación.');
    } finally { setSaving(false); }
  };

  const deleteImport = async (id: string) => {
    if (!confirm('¿Eliminar esta importación y todos sus productos?')) return;
    await supabase.from('imports').delete().eq('id', id);
    if (active?.id === id) { setActive(null); setItems([]); }
    setImports(prev => prev.filter(i => i.id !== id));
  };

  /* ── CRUD Items ── */
  const addItem = async () => {
    if (!active) return;
    const { data, error } = await supabase
      .from('import_items').insert([emptyItem(active.id)]).select();
    if (!error && data?.[0]) setItems(prev => [...prev, data[0]]);
  };

  const updateItem = async (id: string, field: string, value: any) => {
    setItems(prev => prev.map(it =>
      it.id === id ? { ...it, [field]: field === 'name' ? value : n(value) } : it
    ));
    await supabase.from('import_items').update({ [field]: field === 'name' ? value : n(value) }).eq('id', id);
  };

  const deleteItem = async (id: string) => {
    await supabase.from('import_items').delete().eq('id', id);
    setItems(prev => prev.filter(it => it.id !== id));
  };

  /* ── Update active import field ── */
  const updateField = async (field: string, value: any) => {
    if (!active) return;
    const parsed = field === 'name' || field === 'date' || field === 'notes'
      ? value
      : field === 'tax_auto' ? value : n(value);
    setActive(prev => prev ? { ...prev, [field]: parsed } : prev);
    setForm(prev => ({ ...prev, [field]: parsed }));
    await supabase.from('imports').update({ [field]: parsed }).eq('id', active.id);
    setImports(prev => prev.map(i => i.id === active.id ? { ...i, [field]: parsed } : i));
  };

  /* ══════════════════════════════════════════════════════════════ */
  /* ── Financial Calculations (all reactive via useMemo) ──       */
  /* ══════════════════════════════════════════════════════════════ */

  const calc = useMemo(() => {
    if (!active) return null;
    const a = active;

    // Impuestos
    const cifValue = n(a.declared_value) + n(a.freight);
    const taxCalc = a.tax_auto ? cifValue * 0.18 : n(a.tax_amount);

    // Total mercancía real (FOB Real)
    const totalMercancia = n(a.real_value) > 0
      ? n(a.real_value)
      : (items.length > 0
          ? items.reduce((s, it) => s + n(it.quantity) * n(it.unit_cost), 0)
          : n(a.declared_value));

    // Total costos extra
    const totalExtra = n(a.freight) + n(a.payment_fee) + n(a.customs_clearance) + taxCalc + n(a.local_freight);

    // Factor de prorrateo
    const factor = totalMercancia > 0 ? totalExtra / totalMercancia : 0;

    // Inversión total
    const inversionTotal = totalMercancia + totalExtra;

    // Por producto
    const rows = items.map(it => {
      const qty = n(it.quantity);
      const uc  = n(it.unit_cost);
      const pvp = n(it.sale_price);
      const landed = uc * (1 + factor);
      const ganancia = pvp - landed;
      const margen = pvp > 0 ? (ganancia / pvp) * 100 : 0;
      const costoTotalAsignado = qty * landed;
      const breakEven = pvp > 0 ? Math.ceil(costoTotalAsignado / pvp) : 0;
      return { ...it, landed, ganancia, margen, breakEven, costoTotalAsignado };
    });

    // Globales
    const ventaPotencial = items.reduce((s, it) => s + n(it.quantity) * n(it.sale_price), 0);
    const gananciaBruta = ventaPotencial - inversionTotal;
    const roi = inversionTotal > 0 ? (gananciaBruta / inversionTotal) * 100 : 0;

    return {
      cifValue, taxCalc, totalMercancia, totalExtra, factor,
      inversionTotal, ventaPotencial, gananciaBruta, roi, rows
    };
  }, [active, items]);

  /* ══════════════════════════════════════════════════════════════ */
  /* ── RENDER ──                                                  */
  /* ══════════════════════════════════════════════════════════════ */

  // List view (no active import)
  if (!active) {
    return (
      <div style={S.wrap}>
        <div style={S.topBar}>
          <div>
            <h2 style={S.title}>Importaciones & Landed Cost</h2>
            <p style={S.subtitle}>
              {imports.length === 1 ? '1 importación registrada' : `${imports.length} importaciones registradas`}
            </p>
          </div>
          <button style={S.primaryBtn} onClick={() => { setForm(emptyImport()); setShowForm(true); }}>
            <Plus size={16} /> Nueva Importación
          </button>
        </div>

        {/* New Import Form */}
        {showForm && (
          <div style={S.formCard}>
            <h4 style={S.formTitle}>Crear Importación</h4>
            <div style={S.formGrid} className="form-grid">
              <label style={S.fld}>
                <span style={S.fldLabel}><Ship size={12} /> Nombre *</span>
                <input value={form.name || ''} onChange={e => setForm(p => ({ ...p, name: e.target.value }))}
                  placeholder="Ej: Envío DHL Mayo 2026" style={S.input} />
              </label>
              <label style={S.fld}>
                <span style={S.fldLabel}><FileText size={12} /> Fecha</span>
                <input type="date" value={form.date || ''} onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
                  style={S.input} />
              </label>
            </div>
            <div style={S.formActions}>
              <button style={S.ghostBtn} onClick={() => setShowForm(false)}>Cancelar</button>
              <button style={S.primaryBtn} onClick={saveImport} disabled={saving}>
                <Save size={14} /> {saving ? 'Guardando...' : 'Crear'}
              </button>
            </div>
          </div>
        )}

        {/* Imports list */}
        {imports.length === 0 && !showForm ? (
          <div style={S.emptyState}>
            <Ship size={48} strokeWidth={1.2} style={{ color: ACCENT }} />
            <h3 style={S.emptyTitle}>Sin importaciones registradas</h3>
            <p style={S.emptyText}>Crea tu primera importación para calcular el costo real de tus productos.</p>
          </div>
        ) : (
          <div style={S.importsList}>
            {imports.map(imp => (
              <div key={imp.id} style={S.importCard}>
                <div style={S.importCardTop}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={S.importName}>{imp.name}</div>
                    <div style={S.importDate}>{new Date(imp.date + 'T00:00:00').toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' })}</div>
                  </div>
                  <div style={S.importCardActions}>
                    <button style={S.accentBtn} onClick={() => { setActive(imp); setForm(imp); }}>
                      <Calculator size={14} /> Abrir
                    </button>
                    <button style={S.dangerIconBtn} onClick={() => deleteImport(imp.id)} title="Eliminar">
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                {imp.notes && <div style={S.importNotes}>{imp.notes}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  /* ── Detail view (active import) ── */
  return (
    <div style={S.wrap}>
      {/* Top bar */}
      <div style={S.topBar}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button style={S.backBtn} onClick={() => { setActive(null); setItems([]); }}>
            <ChevronLeft size={20} />
          </button>
          <div>
            <h2 style={S.title}>{active.name}</h2>
            <p style={S.subtitle}>Dashboard de Landed Cost</p>
          </div>
        </div>
      </div>

      {/* ── KPI Cards ── */}
      {calc && (
        <div style={S.kpiGrid} className="kpi-grid">
          <KpiCard
            label="Inversión Real Total"
            value={fmtMoney(calc.inversionTotal, 'USD')}
            sub={fmtMoney(calc.inversionTotal, 'PEN')}
            accent={ACCENT}
            icon={<Wallet2 />}
          />
          <KpiCard
            label="Venta Potencial Total"
            value={fmtMoney(calc.ventaPotencial, 'USD')}
            sub={fmtMoney(calc.ventaPotencial, 'PEN')}
            accent="#3B82F6"
            icon={<TrendingUp size={18} />}
          />
          <KpiCard
            label="Ganancia Bruta Global"
            value={fmtMoney(calc.gananciaBruta, 'USD')}
            sub={fmtMoney(calc.gananciaBruta, 'PEN')}
            accent={calc.gananciaBruta >= 0 ? GREEN : RED}
            icon={<DollarSign size={18} />}
          />
          <KpiCard
            label="ROI Estimado"
            value={`${calc.roi.toFixed(1)}%`}
            sub={calc.roi >= 100 ? '¡Doble inversión!' : calc.roi >= 50 ? 'Buen retorno' : 'Margen bajo'}
            accent={calc.roi >= 50 ? GREEN : calc.roi >= 0 ? ACCENT : RED}
            icon={<TrendingUp size={18} />}
          />
        </div>
      )}

      {/* ── Collapsible: Costos de la Operación (Bloque A) ── */}
      <SectionToggle
        title="Costos de la Operación"
        subtitle="Flete, comisiones, aduana e impuestos"
        icon={<Landmark size={16} />}
        defaultOpen={true}
        id="costs"
        expandedId={expandedId}
        setExpandedId={setExpandedId}
      >
        <div style={S.costsGrid} className="costs-grid">
          <CostInput label="Flete Internacional" icon={<Ship size={13} />}
            tooltip="Monto pagado a DHL, FedEx, etc. por el envío aéreo/marítimo."
            value={active.freight} onChange={(v: string) => updateField('freight', v)} />
          <CostInput label="Comisión de Pago" icon={<CreditCard size={13} />}
            tooltip="Comisiones de PayPal, Alibaba Trade Assurance o transferencia bancaria."
            value={active.payment_fee} onChange={(v: string) => updateField('payment_fee', v)} />
          <CostInput label="Nacionalización / Desaduanaje" icon={<Landmark size={13} />}
            tooltip="Pago al agente de aduanas o courier por trámites de desaduanaje."
            value={active.customs_clearance} onChange={(v: string) => updateField('customs_clearance', v)} />
          <CostInput label="Flete Local / Extras" icon={<Truck size={13} />}
            tooltip="Transporte interno desde aduanas hasta tu local, embalajes u otros costos hormiga."
            value={active.local_freight} onChange={(v: string) => updateField('local_freight', v)} />
        </div>

        <hr style={S.divider} />

        {/* Factura + Impuestos */}
        <div style={S.taxSection}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
            <CostInput label="Valor Factura Declarada (FOB Aduana)" icon={<FileText size={13} />}
              tooltip="El valor que el proveedor declaró en la factura (Invoice) para cálculo aduanero y arancelario."
              value={active.declared_value} onChange={(v: string) => updateField('declared_value', v)} />
            <CostInput label="Valor Compra Real (FOB Real)" icon={<DollarSign size={13} />}
              tooltip="El monto real pagado por la mercadería al proveedor (si no ingresas productos detallados abajo, se usará este monto como costo total real de compra)."
              value={active.real_value} onChange={(v: string) => updateField('real_value', v)} />
          </div>

          <div style={S.taxToggleRow}>
            <span style={S.taxLabel}>
              <InfoTip text="El IGV en Perú es 18% sobre el Valor CIF (Factura + Flete)." />
              Impuestos de Aduana:
            </span>
            <div style={S.toggleWrap}>
              <button
                style={{ ...S.toggleBtn, ...(active.tax_auto ? S.toggleActive : {}) }}
                onClick={() => updateField('tax_auto', true)}
              >Auto (18% CIF)</button>
              <button
                style={{ ...S.toggleBtn, ...(!active.tax_auto ? S.toggleActive : {}) }}
                onClick={() => updateField('tax_auto', false)}
              >Manual</button>
            </div>
          </div>

          {active.tax_auto ? (
            <div style={S.taxCalcBox}>
              <div style={S.taxCalcRow}>
                <span>Valor CIF estimado:</span>
                <strong>{fmtMoney(calc?.cifValue || 0, 'USD')}</strong>
              </div>
              <div style={S.taxCalcRow}>
                <span>IGV calculado (18%):</span>
                <strong style={{ color: ACCENT }}>{fmtMoney(calc?.taxCalc || 0, 'USD')}</strong>
              </div>
            </div>
          ) : (
            <CostInput label="Monto de Impuestos (Manual)" icon={<DollarSign size={13} />}
              tooltip="Ingresa el monto exacto cobrado por aduanas/DHL en tu liquidación."
              value={active.tax_amount} onChange={(v: string) => updateField('tax_amount', v)} />
          )}
        </div>

        {/* Resumen costos */}
        {calc && (
          <div style={S.costsSummary}>
            <div style={S.costsSummaryRow}>
              <span>Valor Factura Declarada (FOB Aduana):</span>
              <strong style={{ color: SUB }}>{fmtMoney(n(active.declared_value), 'USD')}</strong>
            </div>
            <div style={S.costsSummaryRow}>
              <span>Total Mercancía Real (FOB Real):</span>
              <strong style={{ color: n(calc.totalMercancia) > n(active.declared_value) ? ACCENT : INK }}>
                {fmtMoney(calc.totalMercancia, 'USD')}
              </strong>
            </div>
            {n(calc.totalMercancia) !== n(active.declared_value) && (
              <div style={{ ...S.costsSummaryRow, fontSize: '12px', opacity: 0.9 }}>
                <span>Diferencia no Declarada (Diferencia de Compra):</span>
                <strong style={{ color: n(calc.totalMercancia) > n(active.declared_value) ? GREEN : RED }}>
                  {n(calc.totalMercancia) > n(active.declared_value) ? '+' : ''}
                  {fmtMoney(n(calc.totalMercancia) - n(active.declared_value), 'USD')}
                </strong>
              </div>
            )}
            <div style={{ ...S.costsSummaryRow, borderTop: `1px solid ${LINE}`, paddingTop: 6, marginTop: 4 }}>
              <span>Total Costos Extra (Logística/Impuestos):</span>
              <strong>{fmtMoney(calc.totalExtra, 'USD')}</strong>
            </div>
            <div style={{ ...S.costsSummaryRow, borderTop: `1px solid ${LINE}`, paddingTop: 8, marginTop: 4 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                Factor de Prorrateo
                <InfoTip text="Los costos extra se distribuyen proporcionalmente al valor real de cada producto. Factor = Total Costos Extra / Total Mercancía Real." />
              </span>
              <strong style={{ color: ACCENT, fontSize: 15 }}>×{calc.factor.toFixed(4)}</strong>
            </div>
          </div>
        )}
      </SectionToggle>

      {/* ── Bloque B: Desglose de Productos ── */}
      <SectionToggle
        title="Desglose de Productos"
        subtitle={`${items.length} SKU${items.length !== 1 ? 's' : ''} en este envío`}
        icon={<Boxes size={16} />}
        defaultOpen={true}
        id="products"
        expandedId={expandedId}
        setExpandedId={setExpandedId}
      >
        <div style={S.tableScroll}>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={S.th}>Producto / SKU</th>
                <th style={{ ...S.th, textAlign: 'center', width: 70 }}>Cant.</th>
                <th style={{ ...S.th, textAlign: 'right', width: 100 }}>Costo Unit.</th>
                <th style={{ ...S.th, textAlign: 'right', width: 100 }}>PVP</th>
                <th style={{ ...S.th, textAlign: 'right', width: 100 }}>
                  Landed Cost
                  <InfoTip text="Costo real final por unidad incluyendo todos los gastos de importación prorrateados. Fórmula: Costo Unit × (1 + Factor de Prorrateo)." style={{ marginLeft: 3 }} />
                </th>
                <th style={{ ...S.th, textAlign: 'right', width: 90 }}>Ganancia</th>
                <th style={{ ...S.th, textAlign: 'right', width: 75 }}>Margen</th>
                <th style={{ ...S.th, textAlign: 'center', width: 80 }}>
                  Break-Even
                  <InfoTip text="Cantidad mínima de unidades a vender para recuperar el costo total asignado a este producto." style={{ marginLeft: 3 }} />
                </th>
                <th style={{ ...S.th, width: 40 }}></th>
              </tr>
            </thead>
            <tbody>
              {calc?.rows.map((row, idx) => (
                <tr key={row.id} style={{ background: idx % 2 === 0 ? CREAM : PAPER }}>
                  <td style={S.td}>
                    <input value={row.name} onChange={e => updateItem(row.id, 'name', e.target.value)}
                      placeholder="Nombre del producto..." style={{ ...S.cellInput, minWidth: 140 }} />
                  </td>
                  <td style={{ ...S.td, textAlign: 'center' }}>
                    <input type="number" min="0" value={row.quantity}
                      onChange={e => updateItem(row.id, 'quantity', e.target.value)}
                      style={{ ...S.cellInput, textAlign: 'center', width: 50 }} />
                  </td>
                  <td style={{ ...S.td, textAlign: 'right' }}>
                    <input type="number" step="0.01" min="0" value={row.unit_cost}
                      onChange={e => updateItem(row.id, 'unit_cost', e.target.value)}
                      style={{ ...S.cellInput, textAlign: 'right', width: 80 }} />
                  </td>
                  <td style={{ ...S.td, textAlign: 'right' }}>
                    <input type="number" step="0.01" min="0" value={row.sale_price}
                      onChange={e => updateItem(row.id, 'sale_price', e.target.value)}
                      style={{ ...S.cellInput, textAlign: 'right', width: 80 }} />
                  </td>
                  <td style={{ ...S.td, textAlign: 'right', fontWeight: 600, color: ACCENT, fontFamily: '"Fraunces", serif' }}>
                    {fmtMoney(row.landed, 'USD')}
                  </td>
                  <td style={{ ...S.td, textAlign: 'right', fontWeight: 600, color: row.ganancia >= 0 ? GREEN : RED }}>
                    {fmtMoney(row.ganancia, 'USD')}
                  </td>
                  <td style={{ ...S.td, textAlign: 'right', fontWeight: 600, color: row.margen >= 40 ? GREEN : row.margen >= 0 ? ACCENT : RED }}>
                    {row.margen.toFixed(1)}%
                  </td>
                  <td style={{ ...S.td, textAlign: 'center', fontWeight: 500, fontSize: 12 }}>
                    {row.breakEven > 0 ? `${row.breakEven} u.` : '—'}
                  </td>
                  <td style={{ ...S.td, textAlign: 'center' }}>
                    <button style={S.rowDelBtn} onClick={() => deleteItem(row.id)} title="Eliminar fila">
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ ...S.td, textAlign: 'center', color: SUB, padding: '24px 12px' }}>
                    Aún no hay productos. Agrega el primer SKU con el botón de abajo.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <button style={{ ...S.accentBtn, marginTop: 10 }} onClick={addItem}>
          <Plus size={14} /> Agregar Producto
        </button>
      </SectionToggle>

      {/* ── Notas ── */}
      <div style={S.notesSection}>
        <label style={S.fld}>
          <span style={S.fldLabel}><FileText size={12} /> Notas de la importación</span>
          <textarea
            value={active.notes || ''}
            onChange={e => updateField('notes', e.target.value)}
            placeholder="Información adicional sobre este envío..."
            style={S.textarea}
            rows={3}
          />
        </label>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════ */
/* ── Sub-components                                            */
/* ══════════════════════════════════════════════════════════════ */

function Wallet2() {
  return <DollarSign size={18} />;
}

function KpiCard({ label, value, sub, accent, icon }: any) {
  return (
    <div style={{ ...S.kpi, borderLeft: `3px solid ${accent}` }}>
      <div style={S.kpiHeader}>
        <span style={{ color: accent, display: 'flex' }}>{icon}</span>
        <span style={S.kpiLabel}>{label}</span>
      </div>
      <div style={{ ...S.kpiValue, color: accent }}>{value}</div>
      <div style={S.kpiSub}>{sub}</div>
    </div>
  );
}

function CostInput({ label, icon, tooltip, value, onChange }: any) {
  return (
    <label style={S.fld}>
      <span style={S.fldLabel}>
        {icon} {label}
        {tooltip && <InfoTip text={tooltip} style={{ marginLeft: 4 }} />}
      </span>
      <div style={S.costInputWrap}>
        <span style={S.costPrefix}>$</span>
        <input
          type="number" step="0.01" min="0"
          value={value || ''}
          onChange={e => onChange(e.target.value)}
          placeholder="0.00"
          style={S.costInput}
        />
      </div>
    </label>
  );
}

function SectionToggle({ title, subtitle, icon, children, defaultOpen, id, expandedId, setExpandedId }: any) {
  const isOpen = expandedId === null ? defaultOpen : expandedId === id;

  const toggle = () => {
    setExpandedId(isOpen ? (expandedId === id ? '__none__' : id) : id);
  };

  // For default open behavior on first render
  const open = expandedId === null ? defaultOpen : expandedId === id;

  return (
    <div style={S.section}>
      <button style={S.sectionHeader} onClick={toggle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
          <span style={{ color: ACCENT, display: 'flex' }}>{icon}</span>
          <div>
            <div style={S.sectionTitle}>{title}</div>
            <div style={S.sectionSub}>{subtitle}</div>
          </div>
        </div>
        {open ? <ChevronUp size={18} style={{ color: SUB }} /> : <ChevronDown size={18} style={{ color: SUB }} />}
      </button>
      {open && <div style={S.sectionBody}>{children}</div>}
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════ */
/* ── Styles                                                    */
/* ══════════════════════════════════════════════════════════════ */

const S: Record<string, React.CSSProperties> = {
  wrap: {
    maxWidth: 1280, margin: '0 auto', padding: '0 16px 40px',
  },
  topBar: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 20, gap: 12, flexWrap: 'wrap',
  },
  title: {
    margin: 0, fontFamily: '"Fraunces", serif', fontSize: 22, fontWeight: 600, color: INK,
  },
  subtitle: {
    margin: '2px 0 0', fontSize: 12, color: SUB,
  },
  backBtn: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 8,
    width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: INK,
  },

  /* ── Buttons ── */
  primaryBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    padding: '10px 18px', background: INK, color: CREAM, border: 'none',
    borderRadius: 10, fontFamily: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer',
  },
  ghostBtn: {
    padding: '10px 18px', background: PAPER, border: `1px solid ${LINE}`,
    borderRadius: 10, cursor: 'pointer', fontSize: 13, fontWeight: 500, color: INK, fontFamily: 'inherit',
  },
  accentBtn: {
    display: 'inline-flex', alignItems: 'center', gap: 5,
    padding: '8px 14px', background: 'transparent', border: `1px solid ${ACCENT}`, color: ACCENT,
    borderRadius: 8, fontFamily: 'inherit', fontSize: 12, fontWeight: 600, cursor: 'pointer',
  },
  dangerIconBtn: {
    background: 'transparent', border: `1px solid ${LINE}`, borderRadius: 8,
    width: 34, height: 34, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', color: RED,
  },

  /* ── Form ── */
  formCard: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 14,
    padding: 16, marginBottom: 16,
  },
  formTitle: {
    margin: '0 0 12px', fontSize: 13, textTransform: 'uppercase' as const,
    color: SUB, letterSpacing: '0.04em', fontWeight: 600,
  },
  formGrid: { display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10 },
  formActions: { display: 'flex', gap: 8, marginTop: 12, justifyContent: 'flex-end' },

  fld: { display: 'flex', flexDirection: 'column' as const, gap: 5 },
  fldLabel: {
    display: 'inline-flex', alignItems: 'center', gap: 5,
    fontSize: 11, color: SUB, fontWeight: 600, textTransform: 'uppercase' as const,
  },
  input: {
    width: '100%', padding: '10px 12px', background: CREAM, border: `1px solid ${LINE}`,
    borderRadius: 8, fontFamily: 'inherit', fontSize: 14, color: INK, outline: 'none',
  },

  /* ── Empty State ── */
  emptyState: {
    display: 'flex', flexDirection: 'column' as const, alignItems: 'center',
    textAlign: 'center' as const, padding: '60px 24px', gap: 10,
  },
  emptyTitle: {
    margin: '8px 0 0', fontFamily: '"Fraunces", serif',
    fontSize: 22, fontWeight: 600,
  },
  emptyText: { margin: 0, color: SUB, fontSize: 14, maxWidth: 360 },

  /* ── Imports List ── */
  importsList: { display: 'flex', flexDirection: 'column' as const, gap: 10 },
  importCard: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 12,
    padding: 14, transition: 'border-color 0.2s',
  },
  importCardTop: { display: 'flex', alignItems: 'center', gap: 12 },
  importName: { fontSize: 15, fontWeight: 600, color: INK },
  importDate: { fontSize: 12, color: SUB, marginTop: 2 },
  importNotes: {
    fontSize: 12, color: SUB, marginTop: 8,
    padding: '8px 0 0', borderTop: `1px solid ${LINE}`,
  },
  importCardActions: { display: 'flex', gap: 6, flexShrink: 0 },

  /* ── KPI Cards ── */
  kpiGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)',
    gap: 10, marginBottom: 16,
  },
  kpi: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 12,
    padding: 14,
  },
  kpiHeader: {
    display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6,
  },
  kpiLabel: {
    fontSize: 10.5, color: SUB, fontWeight: 600,
    textTransform: 'uppercase' as const, letterSpacing: '0.04em',
  },
  kpiValue: {
    fontFamily: '"Fraunces", serif', fontSize: 20, fontWeight: 600,
  },
  kpiSub: { fontSize: 12, color: SUB, marginTop: 2 },

  /* ── Section Toggle ── */
  section: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 14,
    marginBottom: 14, overflow: 'hidden',
  },
  sectionHeader: {
    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '14px 16px', background: 'transparent', border: 'none',
    cursor: 'pointer', color: INK, fontFamily: 'inherit',
  },
  sectionTitle: { fontSize: 14, fontWeight: 600 },
  sectionSub: { fontSize: 11, color: SUB, marginTop: 1 },
  sectionBody: { padding: '0 16px 16px' },

  /* ── Costs Grid ── */
  costsGrid: {
    display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10,
  },
  costInputWrap: {
    display: 'flex', alignItems: 'center',
    background: CREAM, border: `1px solid ${LINE}`, borderRadius: 8,
    overflow: 'hidden',
  },
  costPrefix: {
    padding: '0 8px 0 10px', color: SUB, fontSize: 13, fontWeight: 600,
    background: PAPER, height: '100%', display: 'flex', alignItems: 'center',
    borderRight: `1px solid ${LINE}`, lineHeight: '38px',
  },
  costInput: {
    flex: 1, padding: '10px 10px', background: 'transparent', border: 'none',
    fontFamily: 'inherit', fontSize: 14, color: INK, outline: 'none', width: '100%',
  },
  divider: {
    border: 'none', borderBottom: `1px solid ${LINE}`, margin: '14px 0',
  },

  /* ── Tax Section ── */
  taxSection: { display: 'flex', flexDirection: 'column' as const, gap: 10 },
  taxRow: { display: 'grid', gridTemplateColumns: '1fr', gap: 10 },
  taxToggleRow: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    gap: 12, flexWrap: 'wrap' as const,
  },
  taxLabel: {
    display: 'flex', alignItems: 'center', gap: 5,
    fontSize: 12, color: SUB, fontWeight: 600,
  },
  toggleWrap: {
    display: 'flex', borderRadius: 8, overflow: 'hidden',
    border: `1px solid ${LINE}`,
  },
  toggleBtn: {
    padding: '7px 14px', border: 'none', background: CREAM,
    fontSize: 12, fontWeight: 500, cursor: 'pointer', color: SUB,
    fontFamily: 'inherit', transition: 'all 0.15s',
  },
  toggleActive: {
    background: ACCENT, color: '#000', fontWeight: 600,
  },
  taxCalcBox: {
    background: CREAM, border: `1px solid ${LINE}`, borderRadius: 8,
    padding: 12, display: 'flex', flexDirection: 'column' as const, gap: 6,
  },
  taxCalcRow: {
    display: 'flex', justifyContent: 'space-between', fontSize: 13,
    color: SUB,
  },

  /* ── Costs Summary ── */
  costsSummary: {
    background: CREAM, border: `1px solid ${LINE}`, borderRadius: 8,
    padding: 12, marginTop: 14,
    display: 'flex', flexDirection: 'column' as const, gap: 6,
  },
  costsSummaryRow: {
    display: 'flex', justifyContent: 'space-between', fontSize: 13, color: INK,
  },

  /* ── Table ── */
  tableScroll: {
    overflowX: 'auto' as const,
    border: `1px solid ${LINE}`, borderRadius: 10,
  },
  table: {
    width: '100%', borderCollapse: 'collapse' as const,
    fontSize: 12.5, textAlign: 'left' as const,
  },
  th: {
    background: CREAM, borderBottom: `1px solid ${LINE}`,
    padding: '10px 10px', color: SUB, fontWeight: 600,
    fontSize: 10.5, textTransform: 'uppercase' as const, letterSpacing: '0.04em',
    whiteSpace: 'nowrap' as const,
  },
  td: {
    padding: '6px 10px', borderBottom: `1px solid ${LINE}`,
    verticalAlign: 'middle' as const,
  },
  cellInput: {
    background: 'transparent', border: `1px solid transparent`,
    borderRadius: 4, padding: '6px 6px',
    fontFamily: 'inherit', fontSize: 13, color: INK, outline: 'none',
    transition: 'border-color 0.15s',
  },
  rowDelBtn: {
    background: 'transparent', border: 'none', color: RED,
    cursor: 'pointer', padding: 4, display: 'flex',
    alignItems: 'center', justifyContent: 'center',
  },

  /* ── Notes ── */
  notesSection: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 14,
    padding: 16, marginBottom: 14,
  },
  textarea: {
    width: '100%', padding: '10px 12px', background: CREAM,
    border: `1px solid ${LINE}`, borderRadius: 8,
    fontFamily: 'inherit', fontSize: 13, color: INK, outline: 'none',
    resize: 'vertical' as const, minHeight: 60,
  },
};
