import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search, Plus, Pencil, Trash2, Package, X, ExternalLink,
  ImageIcon, TrendingUp, AlertTriangle, PackageX, PackageCheck,
  Calendar, Truck, Tag, DollarSign, Hash, Link2, Save, ChevronLeft,
  Filter, Boxes, Wallet, Sparkles, Ship, Box, Lock
} from 'lucide-react';
import { supabase, uploadImage } from './lib/supabase';
import type { InventoryItem, ItemCategory, ItemStatus } from './types/inventory';
import LandedCostDashboard from './components/LandedCostDashboard';
import {
  LineChart, Line, BarChart, Bar, Cell, PieChart, Pie,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';


/* ---------- Supabase storage adapter ---------- */
const storage = {
  async getAll() {
    try {
      const { data, error } = await supabase
        .from('inventory')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data || [];
    } catch (e) {
      console.error('Error fetching inventory:', e);
      return [];
    }
  },
  async save(item: Partial<InventoryItem>) {
    try {
      const cleanItem = {
        ...item,
        unit_cost: item.unit_cost !== undefined ? (Number(item.unit_cost) || 0) : undefined,
        sale_price: item.sale_price !== undefined ? (Number(item.sale_price) || 0) : undefined,
        stock: item.stock !== undefined ? (Number(item.stock) || 0) : undefined,
      };
      if (item.id) {
        const { data, error } = await supabase
          .from('inventory')
          .update(cleanItem)
          .eq('id', item.id)
          .select();
        if (error) throw error;
        return data?.[0];
      } else {
        const { data, error } = await supabase
          .from('inventory')
          .insert([cleanItem])
          .select();
        if (error) throw error;
        return data?.[0];
      }
    } catch (e) {
      console.error('Error saving item:', e);
      return null;
    }
  },
  async remove(id: string) {
    try {
      const { error } = await supabase
        .from('inventory')
        .delete()
        .eq('id', id);
      if (error) throw error;
      return true;
    } catch (e) {
      console.error('Error removing item:', e);
      return false;
    }
  }
};

/* ---------- Constants & helpers ---------- */
const STATUS: { value: ItemStatus; label: string; bg: string; fg: string }[] = [
  { value: 'Disponible', label: 'Disponible', bg: '#E8EFE4', fg: '#2C5234' },
  { value: 'Bajo Stock', label: 'Bajo Stock', bg: '#F4ECD8', fg: '#7A5C18' },
  { value: 'Agotado',    label: 'Agotado',    bg: '#EFE0DA', fg: '#7A3A2A' },
  { value: 'En Camino',  label: 'En Camino',  bg: '#E0E7FF', fg: '#3730A3' },
  { value: 'Vendido',    label: 'Vendido',    bg: '#FEE2E2', fg: '#DC2626' },
];

const statusMeta = (v: ItemStatus) => STATUS.find(s => s.value === v) || STATUS[0];

const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso: string) => {
  if (!iso) return '--';
  const d = new Date(iso + (iso.length === 10 ? 'T00:00:00' : ''));
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' });
};

const toDirectImageUrl = (url: string): string => {
  if (!url) return '';
  const cleanUrl = url.trim();
  if (cleanUrl.includes('drive.google.com')) {
    const match = cleanUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (match && match[1]) {
      return `https://drive.google.com/uc?export=view&id=${match[1]}`;
    }
    const idMatch = cleanUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (idMatch && idMatch[1]) {
      return `https://drive.google.com/uc?export=view&id=${idMatch[1]}`;
    }
  }
  return cleanUrl;
};

const suggestSKU = (brand = '', model = '') => {
  const b = (brand || 'GEN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'GEN';
  const m = (model || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return [b, m, rand].filter(Boolean).join('-');
};

const emptyProduct = (category: ItemCategory): Partial<InventoryItem> => ({
  sku: '', brand: '', model: '', image_url: '', product_url: '',
  supplier: '', entry_date: todayISO(), stock: 0,
  unit_cost: 0, sale_price: 0, status: 'Disponible', category
});

/* ============================================================ */

export default function InventoryApp() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('order96_authenticated') === 'true';
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [items, setItems]       = useState<InventoryItem[]>([]);
  const [sales, setSales]       = useState<any[]>([]);
  const [loading, setLoading]   = useState(true);
  const [query, setQuery]       = useState('');
  const [activeTab, setActiveTab] = useState<'Producto' | 'Empaque' | 'Ganancias' | 'Importaciones'>('Producto');
  const [brandFilter, setBrandFilter]   = useState('todas');
  const statusFilter = 'todos';
  const [editing, setEditing]   = useState<Partial<InventoryItem> | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<InventoryItem | null>(null);
  const [exchangeRate, setExchangeRate] = useState<number>(() => {
    const saved = localStorage.getItem('order96_exchange_rate');
    return saved ? parseFloat(saved) : 3.75;
  });

  const handlePinSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (pinInput === '9696') {
      setIsAuthenticated(true);
      localStorage.setItem('order96_authenticated', 'true');
      setPinError(false);
      setPinInput('');
    } else {
      setPinError(true);
      setPinInput('');
      setTimeout(() => setPinError(false), 500);
    }
  };

  const handleKeypadPress = (val: string) => {
    if (val === 'clear') {
      setPinInput('');
    } else if (val === 'enter') {
      handlePinSubmit();
    } else {
      if (pinInput.length < 4) {
        const nextPin = pinInput + val;
        setPinInput(nextPin);
        if (nextPin.length === 4) {
          setTimeout(() => {
            if (nextPin === '9696') {
              setIsAuthenticated(true);
              localStorage.setItem('order96_authenticated', 'true');
              setPinError(false);
              setPinInput('');
            } else {
              setPinError(true);
              setPinInput('');
              setTimeout(() => setPinError(false), 500);
            }
          }, 150);
        }
      }
    }
  };

  const handleLock = () => {
    localStorage.removeItem('order96_authenticated');
    setIsAuthenticated(false);
  };

  // Load Google Fonts
  useEffect(() => {
    const id = 'inv-fonts';
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=UnifrakturMaguntia&family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Manrope:wght@400;500;600;700&display=swap';
    document.head.appendChild(link);
  }, []);

  // Initial load
  useEffect(() => {
    refreshData();
    refreshSales();
  }, []);

  // Auto-fetch exchange rate from API
  useEffect(() => {
    async function loadExchangeRate() {
      try {
        const res = await fetch('https://open.er-api.com/v6/latest/USD');
        if (!res.ok) throw new Error('API response not ok');
        const data = await res.json();
        if (data && data.rates && data.rates.PEN) {
          const rate = data.rates.PEN;
          setExchangeRate(rate);
          localStorage.setItem('order96_exchange_rate', rate.toString());
          console.log('Tasa de cambio cargada de la API:', rate);
        }
      } catch (err) {
        console.warn('No se pudo obtener la tasa de cambio de la API, usando cache:', err);
      }
    }
    loadExchangeRate();
  }, []);

  useEffect(() => {
    localStorage.setItem('order96_exchange_rate', exchangeRate.toString());
  }, [exchangeRate]);

  const refreshData = async () => {
    setLoading(true);
    const data = await storage.getAll();
    setItems(data);
    setLoading(false);
  };



  const refreshSales = async () => {
    try {
      const { data, error } = await supabase
        .from('sales')
        .select(`
          id,
          item_id,
          quantity,
          sale_price,
          unit_cost,
          sold_at,
          inventory (
            sku,
            brand,
            model,
            category
          )
        `)
        .order('sold_at', { ascending: false });
      if (error) throw error;
      setSales(data || []);
    } catch (e) {
      console.error('Error fetching sales:', e);
    }
  };

  const fmtMoney = (n: number, currency: 'USD' | 'PEN' = 'USD') => {
    const amount = currency === 'PEN' ? n * exchangeRate : n;
    return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'es-PE', {
      style: 'currency', currency: currency, minimumFractionDigits: 2
    }).format(Number(amount) || 0);
  };

  const brands = useMemo(() => {
    const set = new Set(items.map(p => p.brand).filter(Boolean));
    return ['todas', ...Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))];
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const targetCat = activeTab === 'Ganancias' ? 'Producto' : activeTab;
    return items.filter(p => {
      if (p.category !== targetCat) return false;
      if (brandFilter !== 'todas' && p.brand !== brandFilter) return false;
      if (statusFilter !== 'todos' && p.status !== statusFilter) return false;
      if (!q) return true;
      return [p.sku, p.brand, p.model, p.supplier]
        .some(f => (f || '').toLowerCase().includes(q));
    });
  }, [items, query, brandFilter, statusFilter, activeTab]);

  const stats = useMemo(() => {
    let units = 0, value = 0, cost = 0, low = 0, out = 0;
    const targetCat = activeTab === 'Ganancias' ? 'Producto' : activeTab;
    const categoryItems = items.filter(i => i.category === targetCat);
    for (const p of categoryItems) {
      const s = Number(p.stock) || 0;
      units += s;
      value += s * (Number(p.sale_price) || 0);
      cost  += s * (Number(p.unit_cost)  || 0);
      if (s === 0) out++; else if (s < 5) low++;
    }
    return { units, value, cost, profit: value - cost, low, out, count: categoryItems.length };
  }, [items, activeTab]);

  const salesStats = useMemo(() => {
    let revenue = 0;
    let cost = 0;
    sales.forEach(s => {
      revenue += (Number(s.sale_price) || 0) * (Number(s.quantity) || 1);
      cost += (Number(s.unit_cost) || 0) * (Number(s.quantity) || 1);
    });
    const profit = revenue - cost;
    const margin = revenue === 0 ? 0 : (profit / revenue) * 100;
    return { revenue, cost, profit, margin, count: sales.length };
  }, [sales]);

  const onSave = async (item: Partial<InventoryItem>) => {
    let finalItem = { ...item };
    const prevItem = items.find(i => i.id === item.id);
    const isNowSold = item.status === 'Vendido' && (!prevItem || prevItem.status !== 'Vendido');
    
    if (isNowSold && item.stock && item.stock > 0) {
      finalItem.stock = item.stock - 1;
    }

    const saved = await storage.save(finalItem);
    if (saved) {
      if (item.id) {
        setItems(prev => prev.map(p => p.id === saved.id ? saved : p));
      } else {
        setItems(prev => [saved, ...prev]);
      }

      if (isNowSold) {
        try {
          await supabase
            .from('sales')
            .insert([{
              item_id: saved.id,
              quantity: 1,
              sale_price: Number(saved.sale_price) || 0,
              unit_cost: Number(saved.unit_cost) || 0,
              sold_at: new Date().toISOString()
            }]);
          refreshSales();
        } catch (e) {
          console.error('Error logging sale from form:', e);
        }
      }
    }
    setEditing(null);
  };

  const onSell = async (item: InventoryItem) => {
    if (item.stock <= 0) return;
    
    const newStock = item.stock - 1;
    const newStatus = newStock === 0 ? 'Agotado' : (newStock < 5 ? 'Bajo Stock' : 'Disponible');
    
    // Optimistic UI update
    setItems(prev => prev.map(p => p.id === item.id ? { ...p, stock: newStock, status: newStatus } : p));
    
    try {
      const { error: saleError } = await supabase
        .from('sales')
        .insert([{
          item_id: item.id,
          quantity: 1,
          sale_price: Number(item.sale_price) || 0,
          unit_cost: Number(item.unit_cost) || 0,
          sold_at: new Date().toISOString()
        }]);
        
      if (saleError) throw saleError;
      
      const { error: invError } = await supabase
        .from('inventory')
        .update({ stock: newStock, status: newStatus })
        .eq('id', item.id);
        
      if (invError) throw invError;
      
      refreshSales();
    } catch (e) {
      console.error('Error recording sale:', e);
      refreshData();
      alert('Error al registrar la venta. Por favor intenta de nuevo.');
    }
  };

  const onDelete = async (id: string) => {
    const ok = await storage.remove(id);
    if (ok) {
      setItems(prev => prev.filter(p => p.id !== id));
    }
    setConfirmDelete(null);
    if (editing && editing.id === id) setEditing(null);
  };



  const handleUpdateExchange = () => {
    const newRate = prompt('Actualizar tipo de cambio (USD a PEN):', exchangeRate.toString());
    if (newRate && !isNaN(parseFloat(newRate))) {
      setExchangeRate(parseFloat(newRate));
    }
  };


  if (!isAuthenticated) {
    return (
      <div style={styles.lockScreen}>
        <style>{globalCSS}</style>
        <div className={`lock-card ${pinError ? 'shake' : ''}`} style={styles.lockCard}>
          <div style={styles.lockIconWrap}>
            <Lock size={28} style={{ color: ACCENT }} className="pulse-lock" />
          </div>
          <h1 style={{
            fontFamily: '"UnifrakturMaguntia", cursive',
            fontSize: '36px',
            color: '#0e0e0e',
            WebkitTextStroke: '1.2px #FBF7F0',
            textShadow: '0 4px 8px rgba(0, 0, 0, 0.95), 0 0 12px rgba(0, 0, 0, 0.75)',
            letterSpacing: '1.5px',
            textAlign: 'center',
            margin: '0 0 4px 0'
          }}>Order96</h1>
          <p style={styles.lockSubtitle}>Acceso Privado</p>
          
          <div style={{ width: '100%' }}>
            <form onSubmit={handlePinSubmit} style={styles.lockForm}>
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="••••"
                maxLength={4}
                style={styles.lockInput}
                autoFocus
                inputMode="numeric"
                pattern="[0-9]*"
              />
            </form>
            {pinError && (
              <p style={{
                color: '#9A3A2A',
                fontSize: '12px',
                marginTop: '8px',
                textAlign: 'center',
                fontWeight: 'bold',
                letterSpacing: '0.05em'
              }}>
                PIN INCORRECTO
              </p>
            )}
          </div>

          <div style={styles.keypad}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => handleKeypadPress(num.toString())}
                style={styles.keypadBtn}
                className="keypad-btn"
              >
                {num}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleKeypadPress('clear')}
              style={{ ...styles.keypadBtn, color: '#9A3A2A' }}
              className="keypad-btn"
            >
              C
            </button>
            <button
              type="button"
              onClick={() => handleKeypadPress('0')}
              style={styles.keypadBtn}
              className="keypad-btn"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => handleKeypadPress('enter')}
              style={styles.keypadBtnEnter}
              className="keypad-btn-enter"
            >
              ✓
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <style>{globalCSS}</style>

      {/* Header */}
      <header style={styles.header}>
        <div style={styles.headerInner}>
          <div style={styles.logoWrap}>
            <button 
              onClick={() => setActiveTab('Importaciones')} 
              style={styles.logoBadge} 
              className="logo-badge-btn"
              title="Dashboard de Importaciones"
            >
              <Box size={18} strokeWidth={2} />
            </button>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h1 style={{
                  ...styles.h1, 
                  fontFamily: '"UnifrakturMaguntia", cursive', 
                  fontSize: '36px',
                  color: '#0e0e0e',
                  WebkitTextStroke: '1.2px #FBF7F0',
                  textShadow: '0 4px 8px rgba(0, 0, 0, 0.95), 0 0 12px rgba(0, 0, 0, 0.75)',
                  letterSpacing: '1px'
                }}>Order96</h1>
              </div>
              <p style={styles.h1Sub}>
                {activeTab === 'Ganancias' 
                  ? 'Reportes y metricas financieras' 
                  : `${stats.count} ${stats.count === 1 ? 'item' : 'items'} en ${activeTab}`}
              </p>
            </div>
          </div>
          <div style={{display: 'flex', gap: '8px', alignItems: 'center'}}>
             <button 
                style={styles.exchangeBtn} 
                onClick={handleUpdateExchange}
                title="Cambiar TC"
              >
                <DollarSign size={14} /> 1 = {exchangeRate.toFixed(2)} PEN
              </button>
             <button 
                style={styles.lockHeaderBtn} 
                onClick={handleLock}
                className="lock-header-btn"
                title="Bloquear Aplicación"
              >
                <Lock size={14} />
              </button>
          </div>
        </div>

        {/* Categories Tab */}
        <div style={styles.categoryTabs} className="inv-category-tabs">
          <button 
            style={{...styles.categoryTab, ...(activeTab === 'Producto' ? styles.categoryTabActive : {})}}
            className="inv-category-tab"
            onClick={() => { setActiveTab('Producto'); setBrandFilter('todas'); }}
          >
            <ShoppingBagIcon active={activeTab === 'Producto'} /> Productos
          </button>
          <button 
            style={{...styles.categoryTab, ...(activeTab === 'Empaque' ? styles.categoryTabActive : {})}}
            className="inv-category-tab"
            onClick={() => { setActiveTab('Empaque'); setBrandFilter('todas'); }}
          >
            <Boxes size={18} /> Empaques
          </button>
          <button 
            style={{...styles.categoryTab, ...(activeTab === 'Ganancias' ? styles.categoryTabActive : {})}}
            className="inv-category-tab"
            onClick={() => { setActiveTab('Ganancias'); }}
          >
            <TrendingUp size={18} /> Ganancias
          </button>
          <button 
            style={{...styles.categoryTab, ...(activeTab === 'Importaciones' ? styles.categoryTabActive : {})}}
            className="inv-category-tab"
            onClick={() => { setActiveTab('Importaciones'); }}
          >
            <Ship size={18} /> Importaciones
          </button>
        </div>

        {/* Stats strip */}
        {activeTab !== 'Importaciones' && (
        <div style={styles.statsStrip}>
          {activeTab === 'Ganancias' ? (
            <>
              <Stat icon={<Boxes size={14} />}      label="U. Vendidas"  value={salesStats.count} />
              <Stat icon={<Wallet size={14} />}     label="Ingresos Real" value={fmtMoney(salesStats.revenue, 'USD')} tone="accent" />
              <Stat icon={<Boxes size={14} />}      label="Costo COGS"   value={fmtMoney(salesStats.cost, 'USD')} />
              <Stat icon={<TrendingUp size={14} />} label="Ganancia Real" value={fmtMoney(salesStats.profit, 'USD')} tone="accent" />
              <Stat icon={<Sparkles size={14} />}   label="Margen Neto"  value={`${salesStats.margin.toFixed(1)}%`} tone="accent" />
            </>
          ) : (
            <>
              <Stat icon={<Boxes size={14} />}      label="Stock Total"  value={stats.units.toLocaleString('es-PE')} />
              <Stat icon={<Wallet size={14} />}     label="Valor (USD)"   value={fmtMoney(stats.value, 'USD')} />
              <div onClick={() => setActiveTab('Ganancias')} style={{ cursor: 'pointer' }}>
                <Stat icon={<TrendingUp size={14} />} label="Ganancia Est." value={fmtMoney(stats.profit, 'USD')} tone="accent" />
              </div>
              <Stat icon={<AlertTriangle size={14} />} label="Bajo Stock" value={stats.low}  tone={stats.low ? 'warn' : 'mute'} />
              <Stat icon={<PackageX size={14} />}   label="Agotados"     value={stats.out}  tone={stats.out ? 'danger' : 'mute'} />
            </>
          )}
        </div>
        )}
      </header>

      {/* Filters (only for inventory views) */}
      {activeTab !== 'Ganancias' && activeTab !== 'Importaciones' && (
        <div style={styles.filterBar} className="inv-filter-bar">
          <div style={styles.searchWrap} className="inv-search-wrap">
            <Search size={16} style={{ color: '#9A9082' }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Buscar en ${activeTab.toLowerCase()}...`}
              style={styles.searchInput}
            />
            {query && (
              <button onClick={() => setQuery('')} style={styles.clearBtn} aria-label="Limpiar"><X size={14} /></button>
            )}
          </div>

          <div style={styles.chipsRow} className="inv-chips-row">
            <div style={styles.chipLabel}><Filter size={12} /> Marca</div>
            {brands.map(b => (
              <button
                key={b}
                onClick={() => setBrandFilter(b)}
                style={{
                  ...styles.chip,
                  ...(brandFilter === b ? styles.chipActive : {})
                }}
              >
                {b === 'todas' ? 'Todas' : b}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* List */}
      <main style={styles.main}>
        {activeTab === 'Importaciones' ? (
          <LandedCostDashboard fmtMoney={fmtMoney} exchangeRate={exchangeRate} />
        ) : activeTab === 'Ganancias' ? (
          <AnalyticsPanel
            sales={sales}
            salesStats={salesStats}
            fmtMoney={fmtMoney}
            exchangeRate={exchangeRate}
          />
        ) : loading ? (
          <div style={styles.empty}><p style={styles.emptyText}>Cargando inventario...</p></div>
        ) : filtered.length === 0 ? (
          items.filter(i => i.category === activeTab).length === 0 ? (
            <EmptyState onCreate={() => setEditing(emptyProduct(activeTab))} category={activeTab} />
          ) : (
            <div style={styles.empty}>
              <Search size={32} style={{ color: '#C9BFAF' }} />
              <p style={styles.emptyTitle}>Sin resultados</p>
              <p style={styles.emptyText}>Prueba con otra marca, estado o busqueda.</p>
            </div>
          )
        ) : (
          <div style={styles.grid} className="inv-grid">
            {filtered.map(p => (
              <ProductCard
                key={p.id}
                product={p}
                fmtMoney={fmtMoney}
                onEdit={() => setEditing(p)}
                onDelete={() => setConfirmDelete(p)}
                onSell={onSell}
              />
            ))}
          </div>
        )}
      </main>

      {/* FAB (mobile) */}
      {activeTab !== 'Ganancias' && activeTab !== 'Importaciones' && (
        <button style={styles.fab} className="inv-fab" onClick={() => setEditing(emptyProduct(activeTab))} aria-label="Agregar">
          <Plus size={22} strokeWidth={2.5} />
        </button>
      )}

      {/* Form modal */}
      {editing && (
        <ProductForm
          initial={editing}
          existingBrands={brands.filter(b => b !== 'todas')}
          onClose={() => setEditing(null)}
          onSave={onSave}
          fmtMoney={fmtMoney}
        />
      )}

      {/* Delete confirm */}
      {confirmDelete && (
        <DeleteConfirm
          product={confirmDelete}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={() => onDelete(confirmDelete.id)}
        />
      )}


    </div>
  );
}

/* ============================================================ */

function ShoppingBagIcon({ active }: { active: boolean }) {
  return <Package size={18} style={{ color: active ? '#FBF7F0' : 'inherit' }} />;
}

function Stat({ icon, label, value, tone = 'default' }: any) {
  const tones: any = {
    default: { color: '#F3F4F6' },
    accent:  { color: '#D4AF37' },
    warn:    { color: '#F59E0B' },
    danger:  { color: '#EF4444' },
    mute:    { color: '#9CA3AF' },
  };
  return (
    <div style={styles.stat}>
      <div style={styles.statLabel}>{icon}<span>{label}</span></div>
      <div style={{ ...styles.statValue, ...tones[tone] }}>{value}</div>
    </div>
  );
}

function ProductCard({ product, fmtMoney, onEdit, onDelete, onSell }: any) {
  const uCost = Number(product.unit_cost) || 0;
  const sPrice = Number(product.sale_price) || 0;
  const stock = Number(product.stock) || 0;
  
  const p = sPrice - uCost;
  const m = sPrice === 0 ? 0 : (p / sPrice) * 100;
  
  const st = statusMeta(product.status);
  const stockTone =
    stock === 0 ? { bg: '#EFE0DA', fg: '#9A3A2A', label: 'Agotado' } :
    stock < 5  ? { bg: '#F4ECD8', fg: '#7A5C18', label: `${stock} unid.` } :
                 { bg: '#E8EFE4', fg: '#2C5234', label: `${stock} unid.` };

  return (
    <article style={styles.card}>
      <div style={styles.cardTop}>
        <div style={styles.thumbWrap}>
          {product.image_url ? (
            <img
              src={toDirectImageUrl(product.image_url)}
              alt={product.model}
              style={styles.thumb}
              onError={(e: any) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'flex'; }}
            />
          ) : null}
          <div style={{ ...styles.thumbFallback, display: product.image_url ? 'none' : 'flex' }}>
            <ImageIcon size={22} strokeWidth={1.5} />
          </div>
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={styles.cardBrand}>{product.brand || '--'}</div>
          <h3 style={styles.cardTitle}>{product.model || 'Sin modelo'}</h3>
          <div style={styles.cardSku}><Hash size={11} />{product.sku || 'SIN-SKU'}</div>
        </div>

        <span style={{ ...styles.badge, background: stockTone.bg, color: stockTone.fg }}>
          {stockTone.label}
        </span>
      </div>

      <div style={styles.cardMeta}>
        <div style={styles.metaItem}><Truck size={12} /><span>{product.supplier || '--'}</span></div>
        <div style={styles.metaItem}><Calendar size={12} /><span>{fmtDate(product.entry_date)}</span></div>
      </div>

      <div style={styles.priceRow}>
        <div>
          <div style={styles.priceLabel}>Venta</div>
          <div style={{ ...styles.priceVal, fontWeight: 600 }}>{fmtMoney(sPrice, 'USD')}</div>
          <div style={styles.priceSecondary}>{fmtMoney(sPrice, 'PEN')}</div>
        </div>
        <div>
          <div style={styles.priceLabel}>Ganancia</div>
          <div style={{ ...styles.priceVal, color: p >= 0 ? '#10B981' : '#EF4444', fontWeight: 600 }}>{fmtMoney(p, 'USD')}</div>
          <div style={styles.priceSecondary}>{fmtMoney(p, 'PEN')}</div>
        </div>
        <div>
          <div style={styles.priceLabel}>Margen</div>
          <div style={{ ...styles.priceVal, color: m >= 0 ? '#F59E0B' : '#EF4444', fontWeight: 600, fontSize: 16 }}>
            {m.toFixed(1)}%
          </div>
        </div>
      </div>

      <div style={styles.cardFoot}>
        <span style={{ ...styles.statusPill, background: st.bg, color: st.fg }}>
          {product.status === 'Vendido' ? <PackageCheck size={12} style={{marginRight: 4}} /> : <span style={{ ...styles.statusDot, background: st.fg }} />}
          {st.label}
        </span>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button 
            onClick={() => onSell(product)} 
            disabled={stock === 0}
            style={{ 
              ...styles.sellBtn, 
              ...(stock === 0 ? styles.sellBtnDisabled : {}) 
            }}
            title="Vender 1 unidad"
          >
            <PackageCheck size={14} />
            <span>Vender</span>
          </button>
          {product.product_url && (
            <a href={product.product_url} target="_blank" rel="noopener noreferrer" style={styles.iconBtn} aria-label="Enlace">
              <ExternalLink size={15} />
            </a>
          )}
          <button onClick={onEdit} style={styles.iconBtn} aria-label="Editar">
            <Pencil size={15} />
          </button>
          <button onClick={onDelete} style={{ ...styles.iconBtn, color: '#9A3A2A' }} aria-label="Eliminar">
            <Trash2 size={15} />
          </button>
        </div>
      </div>
    </article>
  );
}

const LOCAL_IMAGES = [
  'IMG_9195.PNG', 'IMG_9197.PNG', 'IMG_9198.PNG', 'IMG_9199.PNG', 'IMG_9200.PNG',
  'IMG_9201.PNG', 'IMG_9202.PNG', 'IMG_9203.PNG', 'IMG_9204.PNG', 'IMG_9205.PNG',
  'IMG_9206.PNG', 'IMG_9207.PNG', 'IMG_9208.PNG', 'IMG_9209.PNG', 'IMG_9210.PNG',
  'IMG_9211.PNG', 'IMG_9212.PNG', 'IMG_9213.PNG', 'IMG_9214.PNG', 'IMG_9215.PNG',
  'IMG_9216.PNG'
];

const LOCAL_BAGS = [
  '31.jpeg', 'barbas.jpeg', 'dandy.jpeg', 'fino.jpeg'
];

function ProductForm({ initial, existingBrands, onClose, onSave, fmtMoney }: any) {
  const [p, setP] = useState(initial);
  const [errors, setErrors] = useState<any>({});
  const [uploading, setUploading] = useState(false);
  const firstRef = useRef<HTMLInputElement>(null);
  const isEdit = Boolean(initial.id);

  useEffect(() => { firstRef.current?.focus(); }, []);

  const set = (k: string, v: any) => setP((prev: any) => ({ ...prev, [k]: v }));

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImage(file);
      if (url) {
        set('image_url', url);
      }
    } catch (err) {
      console.error('Upload failed:', err);
    } finally {
      setUploading(false);
    }
  };

  const validate = () => {
    const e: any = {};
    if (!p.brand.trim()) e.brand = 'Requerido';
    if (!p.model.trim()) e.model = 'Requerido';
    if (!p.sku.trim())   e.sku = 'Requerido';
    if (Number(p.stock) < 0)       e.stock = 'Error';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = () => {
    if (!validate()) return;
    onSave(p);
  };

  const autoSKU = () => set('sku', suggestSKU(p.brand, p.model));
  
  const profitV = (Number(p.sale_price) || 0) - (Number(p.unit_cost) || 0);
  const marginV = (Number(p.sale_price) || 0) === 0 ? 0 : (profitV / (Number(p.sale_price) || 0)) * 100;

  return (
    <div style={styles.modalBackdrop} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div style={styles.modalHeader}>
          <button onClick={onClose} style={styles.modalBack} className="modal-back-btn"><ChevronLeft size={20} /></button>
          <div>
            <div style={styles.modalEyebrow}>{isEdit ? 'Editar registro' : 'Nuevo registro'}</div>
            <h2 style={styles.modalTitle}>{p.model || 'Nuevo Item'}</h2>
          </div>
          <button onClick={onClose} style={styles.modalClose} className="modal-close-btn"><X size={18} /></button>
        </div>

        <div style={styles.modalBody}>
          <div style={styles.previewBox}>
            {p.image_url ? (
              <img src={toDirectImageUrl(p.image_url)} alt="preview" style={styles.previewImg}
                   onError={(e: any) => { e.currentTarget.style.display = 'none'; }} />
            ) : (
              <div style={styles.previewEmpty}>
                <ImageIcon size={28} strokeWidth={1.5} />
                <span>Imagen del producto</span>
              </div>
            )}
          </div>

          <Field label="Imagen del Producto" icon={<ImageIcon size={14} />}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input 
                type="file" 
                accept="image/*" 
                onChange={handleFileChange} 
                style={{ display: 'none' }} 
                id="image-upload-input" 
              />
              <div style={{ display: 'flex', gap: 8 }}>
                <input 
                  ref={firstRef}
                  value={p.image_url} 
                  onChange={(e) => set('image_url', e.target.value)}
                  placeholder="https://... o selecciona de la galería" 
                  style={{ ...styles.input, flex: 1 }} 
                />
                <label 
                  htmlFor="image-upload-input" 
                  style={{ 
                    ...styles.ghostBtn, 
                    cursor: 'pointer', 
                    display: 'inline-flex', 
                    alignItems: 'center', 
                    justifyContent: 'center',
                    padding: '0 14px',
                    margin: 0
                  }}
                >
                  {uploading ? 'Subiendo...' : 'Subir'}
                </label>
              </div>

              {/* Local Gallery Selector */}
              <div style={{ marginTop: 4 }}>
                <div style={{ ...styles.fieldLabel, fontSize: 10, marginBottom: 4 }}>
                  {p.category === 'Empaque' ? 'Galería Local (bolsas)' : 'Galería Local (products-img)'}
                </div>
                <div style={{ 
                  display: 'flex', 
                  gap: 8, 
                  overflowX: 'auto', 
                  padding: '6px 0', 
                  border: `1px solid ${LINE}`,
                  borderRadius: 8,
                  paddingLeft: 8,
                  paddingRight: 8,
                  background: CREAM
                }} className="inv-chips-row">
                  {(p.category === 'Empaque' ? LOCAL_BAGS : LOCAL_IMAGES).map(img => {
                    const imgUrl = p.category === 'Empaque' ? `/bolsas/${img}` : `/products-img/${img}`;
                    const isSelected = p.image_url === imgUrl;
                    return (
                      <button
                        key={img}
                        type="button"
                        onClick={() => set('image_url', imgUrl)}
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 6,
                          border: isSelected ? `2px solid ${ACCENT}` : `1px solid ${LINE}`,
                          padding: 0,
                          background: PAPER,
                          cursor: 'pointer',
                          flexShrink: 0,
                          overflow: 'hidden',
                          boxShadow: isSelected ? `0 0 8px ${ACCENT}55` : 'none',
                          transform: isSelected ? 'scale(1.05)' : 'none',
                          transition: 'all 0.15s'
                        }}
                      >
                        <img 
                          src={imgUrl} 
                          alt={img} 
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }} 
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </Field>

          <div style={styles.row2}>
            <Field label="Marca *" error={errors.brand} icon={<Tag size={14} />}>
              <input list="brand-list" value={p.brand} onChange={(e) => set('brand', e.target.value)}
                     placeholder="Ej: Nike" style={styles.input} />
              <datalist id="brand-list">
                {existingBrands.map((b: string) => <option key={b} value={b} />)}
              </datalist>
            </Field>
            <Field label="Modelo *" error={errors.model} icon={<Package size={14} />}>
              <input value={p.model} onChange={(e) => set('model', e.target.value)}
                     placeholder="Ej: Air Force" style={styles.input} />
            </Field>
          </div>

          <Field label="SKU / ID *" error={errors.sku} icon={<Hash size={14} />}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input value={p.sku} onChange={(e) => set('sku', e.target.value)}
                     placeholder="Ej: NIK-AF1" style={{ ...styles.input, flex: 1 }} />
              <button type="button" onClick={autoSKU} style={styles.ghostBtn}>
                <Sparkles size={14} /> Auto
              </button>
            </div>
          </Field>

          <div style={styles.row2}>
            <Field label="Proveedor" icon={<Truck size={14} />}>
              <input value={p.supplier} onChange={(e) => set('supplier', e.target.value)}
                     placeholder="Distribuidora" style={styles.input} />
            </Field>
            <Field label="Fecha Ingreso" icon={<Calendar size={14} />}>
              <input type="date" value={p.entry_date} onChange={(e) => set('entry_date', e.target.value)}
                     style={styles.input} />
            </Field>
          </div>

          <Field label="Enlace del producto" icon={<Link2 size={14} />}>
            <input value={p.product_url} onChange={(e) => set('product_url', e.target.value)}
                   placeholder="https://..." style={styles.input} />
          </Field>

          <div style={styles.row2}>
            <Field label="Stock" error={errors.stock} icon={<Boxes size={14} />}>
              <input type="number" value={p.stock} onChange={(e) => set('stock', e.target.value)}
                     style={styles.input} />
            </Field>
            <Field label="Estado" icon={<Tag size={14} />}>
              <select value={p.status} onChange={(e) => set('status', e.target.value)} style={styles.input}>
                {STATUS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </Field>
          </div>

          <div style={styles.row2}>
            <Field label="Costo (USD)" icon={<DollarSign size={14} />}>
              <input type="number" step="0.01" value={p.unit_cost}
                     onChange={(e) => set('unit_cost', e.target.value)}
                     style={styles.input} />
            </Field>
            <Field label="Precio Venta (USD)" icon={<DollarSign size={14} />}>
              <input type="number" step="0.01" value={p.sale_price}
                     onChange={(e) => set('sale_price', e.target.value)}
                     style={styles.input} />
            </Field>
          </div>

          <div style={styles.calcBox}>
            <div>
              <div style={styles.calcLabel}>Ganancia Est.</div>
              <div style={{ ...styles.calcVal, color: profitV >= 0 ? '#2C5234' : '#9A3A2A' }}>
                {fmtMoney(profitV, 'USD')}
                <div style={{fontSize: 12, opacity: 0.7}}>{fmtMoney(profitV, 'PEN')}</div>
              </div>
            </div>
            <div style={styles.calcDivider} />
            <div>
              <div style={styles.calcLabel}>Margen</div>
              <div style={{ ...styles.calcVal, color: marginV >= 0 ? '#A8431F' : '#9A3A2A' }}>
                {marginV.toFixed(1)}%
              </div>
            </div>
          </div>
        </div>

        <div style={styles.modalFoot}>
          <button onClick={onClose} style={styles.ghostBtn2}>Cancelar</button>
          <button onClick={submit} style={styles.primaryBtn}>
            <Save size={15} /> {isEdit ? 'Guardar Cambios' : 'Crear Registro'}
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, icon, error, children }: any) {
  return (
    <label style={styles.field}>
      <span style={styles.fieldLabel}>
        {icon}<span>{label}</span>
        {error && <span style={styles.fieldError}> {error}</span>}
      </span>
      {children}
    </label>
  );
}

function DeleteConfirm({ product, onCancel, onConfirm }: any) {
  return (
    <div style={styles.modalBackdrop} onClick={onCancel}>
      <div style={styles.confirmBox} onClick={(e) => e.stopPropagation()}>
        <div style={{ ...styles.logoBadge, background: '#F4E5DF', color: '#9A3A2A', width: 44, height: 44 }}>
          <Trash2 size={20} />
        </div>
        <h3 style={styles.confirmTitle}>Eliminar este registro?</h3>
        <p style={styles.confirmText}>
          <strong>{product.brand}</strong> {product.model}
          <br />Esta accion borrara el item de la base de datos de Supabase.
        </p>
        <div style={{ display: 'flex', gap: 8, width: '100%', marginTop: 10 }}>
          <button onClick={onCancel} style={{ ...styles.ghostBtn2, flex: 1 }}>Cancelar</button>
          <button onClick={onConfirm} style={{ ...styles.primaryBtn, flex: 1, background: '#9A3A2A' }}>
            Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}

function EmptyState({ onCreate, category }: any) {
  return (
    <div style={styles.empty}>
      <div style={{ ...styles.logoBadge, width: 56, height: 56, background: '#F4E9D8' }}>
        <PackageCheck size={26} />
      </div>
      <p style={styles.emptyTitle}>Inventario de {category} vacio</p>
      <p style={styles.emptyText}>Agrega tu primer item para empezar a llevar el control.</p>
      <button onClick={onCreate} style={{ ...styles.primaryBtn, marginTop: 10 }}>
        <Plus size={16} /> Agregar {category}
      </button>
    </div>
  );
}

function AnalyticsPanel({ sales, fmtMoney }: any) {
  if (sales.length === 0) {
    return (
      <div style={styles.emptyAnalytics}>
        <TrendingUp size={48} style={{ color: ACCENT }} />
        <h3 style={styles.emptyTitle}>Sin datos de ventas</h3>
        <p style={styles.emptyText}>
          Los gráficos y KPIs se activarán a medida que registres ventas. 
          Haga clic en el botón <strong style={{color: ACCENT}}>Vender</strong> en las tarjetas de tus productos.
        </p>
      </div>
    );
  }

  // 1. Line chart: Sales vs Profit by date
  const lineData = useMemo(() => {
    const groups: { [key: string]: { date: string; rawDate: string; ventas: number; ganancias: number } } = {};
    sales.forEach((s: any) => {
      if (!s.sold_at) return;
      const dateObj = new Date(s.sold_at);
      const day = dateObj.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
      const rawDate = s.sold_at.slice(0, 10);
      if (!groups[rawDate]) {
        groups[rawDate] = { date: day, rawDate, ventas: 0, ganancias: 0 };
      }
      const price = Number(s.sale_price) || 0;
      const cost = Number(s.unit_cost) || 0;
      groups[rawDate].ventas += price;
      groups[rawDate].ganancias += (price - cost);
    });
    return Object.values(groups).sort((a, b) => a.rawDate.localeCompare(b.rawDate));
  }, [sales]);

  // 2. Bar chart: Top 10 profitable products
  const barData = useMemo(() => {
    const groups: { [key: string]: { name: string; ganancia: number } } = {};
    sales.forEach((s: any) => {
      const name = s.inventory 
        ? `${s.inventory.brand} ${s.inventory.model}` 
        : (s.item_id ? `Item: ${s.item_id.slice(0, 8)}` : 'Desconocido');
      if (!groups[name]) {
        groups[name] = { name, ganancia: 0 };
      }
      const price = Number(s.sale_price) || 0;
      const cost = Number(s.unit_cost) || 0;
      groups[name].ganancia += (price - cost);
    });
    return Object.values(groups)
      .sort((a, b) => b.ganancia - a.ganancia)
      .slice(0, 10);
  }, [sales]);

  // 3. Category pie chart
  const categoryPieData = useMemo(() => {
    const groups: { [key: string]: { name: string; value: number } } = {};
    sales.forEach((s: any) => {
      const cat = s.inventory?.category || 'Producto';
      if (!groups[cat]) {
        groups[cat] = { name: cat, value: 0 };
      }
      const price = Number(s.sale_price) || 0;
      const cost = Number(s.unit_cost) || 0;
      groups[cat].value += (price - cost);
    });
    return Object.values(groups).filter(g => g.value > 0);
  }, [sales]);

  // 4. Brand pie chart
  const brandPieData = useMemo(() => {
    const groups: { [key: string]: { name: string; value: number } } = {};
    sales.forEach((s: any) => {
      const brand = s.inventory?.brand || 'Sin marca';
      if (!groups[brand]) {
        groups[brand] = { name: brand, value: 0 };
      }
      const price = Number(s.sale_price) || 0;
      const cost = Number(s.unit_cost) || 0;
      groups[brand].value += (price - cost);
    });
    return Object.values(groups)
      .filter(g => g.value > 0)
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);
  }, [sales]);

  const COLORS = ['#D4AF37', '#A8431F', '#2C5234', '#3730A3', '#7A5C18', '#7A3A2A'];

  return (
    <div style={styles.analyticsWrap}>
      <h2 style={styles.sectionTitle}>Analisis de Rentabilidad</h2>
      
      {/* Grid of charts */}
      <div className="analytics-grid">
        
        {/* Trend Line Chart */}
        <div style={styles.chartCard}>
          <h3 style={styles.chartTitle}>Tendencia de Ventas vs. Ganancias</h3>
          <p style={styles.chartSub}>Historial diario de transacciones</p>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid stroke="#222222" strokeDasharray="3 3" />
                <XAxis dataKey="date" stroke="#999999" fontSize={11} tickLine={false} />
                <YAxis stroke="#999999" fontSize={11} tickLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#111111', borderColor: '#222222', borderRadius: 8, color: '#F0F0F0' }}
                  formatter={(val: any) => [fmtMoney(val, 'USD'), '']}
                />
                <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
                <Line type="monotone" dataKey="ventas" name="Ventas" stroke="#D4AF37" strokeWidth={2.5} activeDot={{ r: 6 }} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="ganancias" name="Ganancias" stroke="#A8431F" strokeWidth={2.5} activeDot={{ r: 6 }} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Top Products Bar Chart */}
        <div style={styles.chartCard}>
          <h3 style={styles.chartTitle}>Top 10 Productos Mas Rentables</h3>
          <p style={styles.chartSub}>Ganancia neta acumulada por modelo</p>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} layout="vertical" margin={{ top: 10, right: 10, left: 30, bottom: 5 }}>
                <CartesianGrid stroke="#222222" strokeDasharray="3 3" />
                <XAxis type="number" stroke="#999999" fontSize={11} tickLine={false} />
                <YAxis dataKey="name" type="category" stroke="#999999" fontSize={10} tickLine={false} width={80} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#111111', borderColor: '#222222', borderRadius: 8, color: '#F0F0F0' }}
                  formatter={(val: any) => [fmtMoney(val, 'USD'), 'Ganancia']}
                />
                <Bar dataKey="ganancia" fill="#D4AF37" radius={[0, 4, 4, 0]}>
                  {barData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Categories Pie Chart */}
        <div style={styles.chartCard}>
          <h3 style={styles.chartTitle}>Ganancias por Categoria</h3>
          <p style={styles.chartSub}>Distribucion de ganancia real entre Productos y Empaques</p>
          <div style={{ width: '100%', height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                >
                  {categoryPieData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#111111', borderColor: '#222222', borderRadius: 8, color: '#F0F0F0' }}
                  formatter={(val: any) => [fmtMoney(val, 'USD'), 'Ganancia']}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Brands Pie Chart */}
        <div style={styles.chartCard}>
          <h3 style={styles.chartTitle}>Ganancias por Marca</h3>
          <p style={styles.chartSub}>Top 5 marcas que generan mayor margen de ganancia</p>
          <div style={{ width: '100%', height: 220, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={brandPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={4}
                  dataKey="value"
                >
                  {brandPieData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[(index + 2) % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ backgroundColor: '#111111', borderColor: '#222222', borderRadius: 8, color: '#F0F0F0' }}
                  formatter={(val: any) => [fmtMoney(val, 'USD'), 'Ganancia']}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

      </div>
    </div>
  );
}


/* ============================================================ */
/* Styles                                                       */
/* ============================================================ */

const CREAM = '#050505'; // Deep dark background
const INK = '#F0F0F0'; // Light text
const SUB = '#999999'; 
const LINE = '#222222'; // Darker borders
const PAPER = '#111111'; // Darker cards
const ACCENT = '#D4AF37'; // Gold accent for a gothic feel

const globalCSS = `
  * { box-sizing: border-box; transition: background-color 0.2s, border-color 0.2s; }
  body { margin: 0; background: ${CREAM}; color: ${INK}; }
  .inv-grid { grid-template-columns: 1fr; }
  @media (min-width: 640px) { .inv-grid { grid-template-columns: repeat(2, 1fr); } }
  @media (min-width: 960px) { .inv-grid { grid-template-columns: repeat(3, 1fr); } }
  @media (min-width: 1280px) { .inv-grid { grid-template-columns: repeat(4, 1fr); } }
  
  .inv-fab { transition: transform 0.2s, background-color 0.2s, box-shadow 0.2s !important; }
  .inv-fab:hover { background-color: ${ACCENT} !important; color: ${CREAM} !important; transform: scale(1.08); box-shadow: 0 0 16px rgba(212, 175, 55, 0.5); }
  .inv-fab:active { transform: scale(0.95); }

  .inv-chips-row::-webkit-scrollbar { display: none; }
  input:focus, button:focus { outline: 2px solid ${ACCENT}33; outline-offset: 2px; }
  input, select { color-scheme: dark; } /* Ensures date pickers etc are dark */

  .analytics-grid { display: grid; grid-template-columns: 1fr; gap: 16px; }
  @media (min-width: 768px) {
    .analytics-grid { grid-template-columns: repeat(2, 1fr); }
  }
  @media (max-width: 480px) {
    .sell-text { display: none; }
  }

  .inv-stats-grid { display: grid; grid-template-columns: 1fr; gap: 12px; margin-bottom: 8px; }
  @media (min-width: 480px) {
    .inv-stats-grid { grid-template-columns: 1fr 1.2fr !important; }
  }

  .logo-badge-btn {
    cursor: pointer;
    border: none;
    outline: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: transform 0.2s, background-color 0.2s, box-shadow 0.2s !important;
  }
  .logo-badge-btn:hover {
    background-color: #d8c89b !important;
    transform: scale(1.05);
    box-shadow: 0 0 12px rgba(212, 175, 55, 0.4);
  }
  .logo-badge-btn:active {
    transform: scale(0.95);
  }
  .modal-close-btn {
    transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.1s !important;
  }
  .modal-close-btn:hover {
    background-color: #9A3A2A !important;
    border-color: #EF4444 !important;
    color: #FFFFFF !important;
  }
  .modal-close-btn:active {
    transform: scale(0.95);
  }
  .modal-back-btn {
    transition: color 0.2s, transform 0.2s !important;
  }
  .modal-back-btn:hover {
    color: ${ACCENT} !important;
    transform: translateX(-2px);
  }

  /* PIN Lock screen animations & keypad */
  @keyframes shake {
    0%, 100% { transform: translateX(0); }
    20%, 60% { transform: translateX(-8px); }
    40%, 80% { transform: translateX(8px); }
  }
  .shake {
    animation: shake 0.4s ease-in-out;
  }
  @keyframes pulse {
    0%, 100% { transform: scale(1); opacity: 1; }
    50% { transform: scale(1.1); opacity: 0.8; }
  }
  .pulse-lock {
    animation: pulse 2s infinite ease-in-out;
  }
  .keypad-btn {
    transition: background-color 0.15s, transform 0.15s, border-color 0.15s, box-shadow 0.15s !important;
  }
  .keypad-btn:hover {
    border-color: ${ACCENT}88 !important;
    box-shadow: 0 0 8px ${ACCENT}15;
  }
  .keypad-btn:active {
    transform: scale(0.92);
    background-color: ${LINE} !important;
  }
  .keypad-btn-enter {
    transition: background-color 0.15s, transform 0.15s, border-color 0.15s, box-shadow 0.15s !important;
  }
  .keypad-btn-enter:hover {
    background-color: ${ACCENT}25 !important;
    border-color: ${ACCENT} !important;
    box-shadow: 0 0 10px ${ACCENT}33;
  }
  .keypad-btn-enter:active {
    transform: scale(0.92);
    background-color: ${ACCENT} !important;
    color: #000000 !important;
  }
  .lock-header-btn {
    transition: background-color 0.2s, border-color 0.2s, color 0.2s, transform 0.1s !important;
  }
  .lock-header-btn:hover {
    background-color: #9A3A2A !important;
    border-color: #EF4444 !important;
    color: #FFFFFF !important;
    transform: scale(1.05);
  }
  .lock-header-btn:active {
    transform: scale(0.95);
  }

  /* Categories scroll on mobile */
  .inv-category-tabs {
    overflow-x: auto;
    white-space: nowrap;
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none; /* Firefox */
  }
  .inv-category-tabs::-webkit-scrollbar {
    display: none; /* Chrome, Safari, Opera */
  }
  .inv-category-tab {
    flex-shrink: 0;
  }

  /* Responsive styling for Landed Cost Dashboard */
  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 10px;
    margin-bottom: 16px;
  }
  .costs-grid {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }
  .form-grid {
    display: grid;
    grid-template-columns: 2fr 1fr;
    gap: 10px;
  }
  .inv-filter-bar {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  @media (min-width: 768px) {
    .inv-filter-bar {
      flex-direction: row !important;
      align-items: center;
      justify-content: space-between;
    }
  }
  @media (max-width: 960px) {
    .kpi-grid {
      grid-template-columns: repeat(2, 1fr) !important;
    }
  }
  @media (max-width: 600px) {
    .form-grid {
      grid-template-columns: 1fr !important;
    }
    .kpi-grid {
      grid-template-columns: 1fr !important;
    }
    .costs-grid {
      grid-template-columns: 1fr !important;
    }
  }
`;

const styles: any = {
  page: {
    minHeight: '100vh',
    background: CREAM,
    color: INK,
    fontFamily: '"Manrope", -apple-system, system-ui, sans-serif',
    paddingBottom: 90,
  },
  header: {
    background: CREAM,
    borderBottom: `1px solid ${LINE}`,
    padding: '20px 16px 12px',
    position: 'sticky', top: 0, zIndex: 10,
  },
  headerInner: {
    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    maxWidth: 1280, margin: '0 auto',
  },
  logoWrap: { display: 'flex', alignItems: 'center', gap: 12 },
  logoBadge: {
    width: 36, height: 36, borderRadius: 10,
    background: INK, color: CREAM,
    display: 'flex', alignItems: 'center', justifyContent: 'center',
  },
  h1: {
    margin: 0,
    fontFamily: '"Fraunces", serif',
    fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em',
    lineHeight: 1,
  },
  h1Sub: { margin: '4px 0 0', fontSize: 12, color: SUB, letterSpacing: '0.02em' },
  exchangeBtn: {
    background: `${ACCENT}15`,
    border: `1px solid ${ACCENT}`,
    color: ACCENT,
    borderRadius: 999,
    padding: '6px 12px', fontSize: 12, fontWeight: 800, cursor: 'pointer',
    display: 'flex', alignItems: 'center', gap: 4,
    boxShadow: `0 0 8px ${ACCENT}22`,
  },
  addBtnDesktop: {
    display: 'none',
    alignItems: 'center', gap: 6,
    padding: '10px 16px',
    background: INK, color: CREAM, border: 'none',
    borderRadius: 999, fontFamily: 'inherit', fontSize: 14, fontWeight: 600,
    cursor: 'pointer',
  },
  categoryTabs: {
    maxWidth: 1280, margin: '16px auto 0',
    display: 'flex', gap: 8,
    borderBottom: `1px solid ${LINE}`,
    paddingBottom: 0,
  },
  categoryTab: {
    padding: '10px 16px', border: 'none', background: 'transparent',
    fontSize: 14, fontWeight: 600, cursor: 'pointer', color: SUB,
    display: 'flex', alignItems: 'center', gap: 8, borderBottom: '2px solid transparent'
  },
  categoryTabActive: {
    borderBottomColor: INK, background: INK, color: CREAM, borderRadius: '10px 10px 0 0'
  },
  statsStrip: {
    maxWidth: 1280, margin: '14px auto 0',
    display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
    gap: 6,
    overflowX: 'auto',
  },
  stat: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 12,
    padding: '8px 10px',
    minWidth: 100,
  },
  statLabel: {
    display: 'flex', alignItems: 'center', gap: 4,
    fontSize: 10.5, color: SUB,
    textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  statValue: {
    fontFamily: '"Fraunces", serif',
    fontSize: 16, fontWeight: 600, marginTop: 2,
    whiteSpace: 'nowrap',
  },
  filterBar: {
    maxWidth: 1280, margin: '16px auto 0', padding: '0 16px',
    display: 'flex', flexDirection: 'column', gap: 10,
  },
  searchWrap: {
    display: 'flex', alignItems: 'center', gap: 8,
    background: PAPER, border: `1px solid ${LINE}`,
    borderRadius: 12, padding: '10px 14px',
  },
  searchInput: {
    flex: 1, border: 'none', outline: 'none', background: 'transparent',
    fontFamily: 'inherit', fontSize: 14, color: INK,
  },
  clearBtn: {
    border: 'none', background: 'transparent', cursor: 'pointer',
    color: SUB, padding: 4, display: 'flex',
  },
  chipsRow: {
    display: 'flex', gap: 6, alignItems: 'center',
    overflowX: 'auto', paddingBottom: 2,
  },
  chipLabel: {
    display: 'flex', alignItems: 'center', gap: 4,
    fontSize: 11, color: SUB, fontWeight: 600,
    textTransform: 'uppercase', letterSpacing: '0.06em',
    paddingRight: 4, flexShrink: 0,
  },
  chip: {
    padding: '6px 12px', borderRadius: 999,
    background: PAPER, border: `1px solid ${LINE}`,
    fontSize: 13, fontFamily: 'inherit', color: INK,
    cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0,
  },
  chipActive: {
    background: INK, color: CREAM, borderColor: INK,
    fontWeight: 600,
  },
  main: { maxWidth: 1280, margin: '20px auto 0', padding: '0 16px' },
  grid: { display: 'grid', gap: 12 },
  card: {
    background: PAPER, border: `1px solid ${LINE}`, borderRadius: 16,
    padding: 14, display: 'flex', flexDirection: 'column', gap: 12,
  },
  cardTop: { display: 'flex', gap: 12, alignItems: 'flex-start' },
  thumbWrap: {
    width: 64, height: 64, borderRadius: 10,
    background: CREAM, border: `1px solid ${LINE}`,
    flexShrink: 0, overflow: 'hidden',
    position: 'relative',
  },
  thumb: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  thumbFallback: {
    width: '100%', height: '100%',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    color: '#B5AB99',
  },
  cardBrand: {
    fontSize: 11, color: SUB, fontWeight: 600,
    textTransform: 'uppercase', letterSpacing: '0.08em',
    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  },
  cardTitle: {
    margin: '2px 0', fontFamily: '"Fraunces", serif',
    fontSize: 17, fontWeight: 600, letterSpacing: '-0.01em',
    lineHeight: 1.2,
    overflow: 'hidden', textOverflow: 'ellipsis',
    display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
  },
  cardSku: {
    display: 'inline-flex', alignItems: 'center', gap: 3,
    fontSize: 11, color: SUB, fontFamily: 'ui-monospace, "SF Mono", Consolas, monospace',
  },
  badge: {
    fontSize: 11, fontWeight: 600,
    padding: '3px 8px', borderRadius: 6,
    whiteSpace: 'nowrap', flexShrink: 0,
  },
  cardMeta: {
    display: 'flex', gap: 12, flexWrap: 'wrap',
    fontSize: 12, color: SUB,
  },
  metaItem: {
    display: 'inline-flex', alignItems: 'center', gap: 4,
    minWidth: 0,
  },
  priceRow: {
    display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 8, padding: '10px 0',
    borderTop: `1px dashed ${LINE}`, borderBottom: `1px dashed ${LINE}`,
  },
  priceLabel: {
    fontSize: 10, color: SUB, fontWeight: 600,
    textTransform: 'uppercase', letterSpacing: '0.06em',
  },
  priceVal: { fontSize: 13.5, marginTop: 2, fontVariantNumeric: 'tabular-nums' },
  priceSecondary: { fontSize: 11, opacity: 0.6, fontVariantNumeric: 'tabular-nums' },
  cardFoot: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' },
  statusPill: {
    display: 'inline-flex', alignItems: 'center', gap: 6,
    fontSize: 11, fontWeight: 600, padding: '4px 10px', borderRadius: 999,
  },
  statusDot: { width: 6, height: 6, borderRadius: '50%' },
  iconBtn: {
    background: CREAM, border: `1px solid ${LINE}`, borderRadius: 8,
    width: 32, height: 32,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    color: INK, cursor: 'pointer', textDecoration: 'none',
  },
  fab: {
    position: 'fixed', bottom: 20, right: 16,
    width: 56, height: 56, borderRadius: '50%',
    background: INK, color: CREAM, border: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    boxShadow: '0 8px 24px rgba(0,0,0,0.2)',
    cursor: 'pointer', zIndex: 100,
  },
  empty: {
    display: 'flex', flexDirection: 'column', alignItems: 'center',
    textAlign: 'center', padding: '48px 24px', gap: 8,
  },
  emptyTitle: {
    margin: '8px 0 0', fontFamily: '"Fraunces", serif',
    fontSize: 22, fontWeight: 600, letterSpacing: '-0.01em',
  },
  emptyText: { margin: 0, color: SUB, fontSize: 14, maxWidth: 360 },

  modalBackdrop: {
    position: 'fixed', inset: 0,
    background: 'rgba(31, 27, 22, 0.7)',
    backdropFilter: 'blur(4px)',
    display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
    zIndex: 1000,
  },
  modal: {
    background: CREAM, width: '100%', maxWidth: 560,
    maxHeight: '96vh',
    borderRadius: '24px 24px 0 0',
    display: 'flex', flexDirection: 'column',
    boxShadow: '0 -8px 30px rgba(0,0,0,0.2)',
  },
  modalHeader: {
    display: 'flex', alignItems: 'center', gap: 12,
    padding: '16px',
    borderBottom: `1px solid ${LINE}`,
  },
  modalBack: { background: 'transparent', border: 'none', padding: 4, cursor: 'pointer', color: SUB, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  modalEyebrow: { fontSize: 10.5, color: SUB, fontWeight: 600, textTransform: 'uppercase' },
  modalTitle: { margin: '2px 0 0', fontFamily: '"Fraunces", serif', fontSize: 20, fontWeight: 600 },
  modalClose: { marginLeft: 'auto', background: '#1c1c1c', border: `1px solid #333333`, borderRadius: 8, width: 32, height: 32, cursor: 'pointer', color: INK, display: 'flex', alignItems: 'center', justifyContent: 'center' },
  modalBody: { flex: 1, overflowY: 'auto', padding: '16px', display: 'flex', flexDirection: 'column', gap: 14 },
  modalFoot: { padding: '12px 16px', borderTop: `1px solid ${LINE}`, display: 'flex', gap: 8, background: CREAM },
  previewBox: { width: '100%', height: 160, background: PAPER, border: `1px solid ${LINE}`, borderRadius: 12, overflow: 'hidden', position: 'relative' },
  previewImg: { width: '100%', height: '100%', objectFit: 'contain' },
  previewEmpty: { width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#A89E8B', fontSize: 13, gap: 6 },
  field: { display: 'flex', flexDirection: 'column', gap: 6 },
  fieldLabel: { display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: SUB, fontWeight: 600, textTransform: 'uppercase' },
  fieldError: { color: '#9A3A2A', textTransform: 'none', letterSpacing: 0, fontWeight: 500 },
  input: {
    width: '100%', padding: '12px 14px', background: PAPER, border: `1px solid ${LINE}`, borderRadius: 10,
    fontFamily: 'inherit', fontSize: 15, color: INK, outline: 'none'
  },
  row2: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 },
  calcBox: { display: 'flex', alignItems: 'center', gap: 14, padding: 14, background: '#F4E9D8', borderRadius: 12 },
  calcLabel: { fontSize: 10.5, color: SUB, fontWeight: 600, textTransform: 'uppercase' },
  calcVal: { fontFamily: '"Fraunces", serif', fontSize: 20, fontWeight: 600, marginTop: 2 },
  calcDivider: { width: 1, height: 32, background: '#E0D2B8' },
  ghostBtn: { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '0 14px', background: PAPER, border: `1px solid ${LINE}`, borderRadius: 10, cursor: 'pointer', fontSize: 13 },
  ghostBtn2: { padding: '12px 18px', background: PAPER, border: `1px solid ${LINE}`, borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 500 },
  primaryBtn: { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '12px 18px', background: INK, color: CREAM, border: 'none', borderRadius: 10, cursor: 'pointer', fontSize: 14, fontWeight: 600, flex: 1 },
  confirmBox: { background: CREAM, borderRadius: 20, padding: 24, margin: '0 16px 40px', width: '100%', maxWidth: 380, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' },
  confirmTitle: { margin: 0, fontFamily: '"Fraunces", serif', fontSize: 20, fontWeight: 600 },
  confirmText: { margin: 0, color: SUB, fontSize: 14, lineHeight: 1.5 },

  // New styles
  analyticsWrap: { maxWidth: 1280, margin: '0 auto', padding: '0 8px' },
  sectionTitle: { margin: '0 0 16px', fontSize: 22, fontWeight: 600, color: INK, fontFamily: '"Fraunces", serif' },
  chartCard: { background: PAPER, border: `1px solid ${LINE}`, borderRadius: 16, padding: 16, display: 'flex', flexDirection: 'column' },
  chartTitle: { margin: 0, fontSize: 16, fontWeight: 600, color: INK },
  chartSub: { margin: '4px 0 16px', fontSize: 12, color: SUB },
  emptyAnalytics: { display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', padding: '64px 24px', gap: 12 },
  sellBtn: { background: 'transparent', border: `1px solid ${ACCENT}`, color: ACCENT, borderRadius: 8, padding: '0 10px', height: 32, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 600, cursor: 'pointer' },
  sellBtnDisabled: { border: `1px solid ${LINE}`, color: SUB, cursor: 'not-allowed', opacity: 0.5 },
  lockScreen: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    background: '#020202',
    padding: '16px',
    color: INK,
    fontFamily: '"Manrope", -apple-system, system-ui, sans-serif',
  },
  lockCard: {
    background: PAPER,
    border: `1px solid ${ACCENT}55`,
    borderRadius: 24,
    padding: '32px 24px',
    width: '100%',
    maxWidth: 360,
    textAlign: 'center',
    boxShadow: `0 12px 40px rgba(0, 0, 0, 0.8), 0 0 20px ${ACCENT}15`,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 16,
  },
  lockIconWrap: {
    width: 64,
    height: 64,
    borderRadius: '50%',
    background: `${ACCENT}15`,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    border: `1px solid ${ACCENT}33`,
    marginBottom: 8,
  },
  lockSubtitle: {
    fontSize: 12,
    color: SUB,
    fontWeight: 700,
    letterSpacing: '0.2em',
    margin: '-8px 0 8px 0',
    textTransform: 'uppercase',
  },
  lockForm: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
  },
  lockInput: {
    width: '100%',
    textAlign: 'center',
    background: CREAM,
    border: `1px solid ${LINE}`,
    borderRadius: 12,
    padding: '14px',
    fontSize: 24,
    fontWeight: 'bold',
    color: INK,
    letterSpacing: '8px',
    outline: 'none',
    boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.5)',
    transition: 'border-color 0.2s',
  },
  keypad: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 12,
    width: '100%',
    marginTop: 8,
  },
  keypadBtn: {
    background: CREAM,
    border: `1px solid ${LINE}`,
    color: INK,
    borderRadius: 16,
    height: 52,
    fontSize: 18,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: 'inherit',
    outline: 'none',
  },
  keypadBtnEnter: {
    background: `${ACCENT}15`,
    border: `1px solid ${ACCENT}44`,
    color: ACCENT,
    borderRadius: 16,
    height: 52,
    fontSize: 18,
    fontWeight: 600,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: 'inherit',
    outline: 'none',
  },
  lockHeaderBtn: {
    background: `${LINE}`,
    border: `1px solid ${LINE}`,
    color: SUB,
    borderRadius: 999,
    width: 32,
    height: 32,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'background-color 0.2s, color 0.2s, border-color 0.2s',
  },
};

