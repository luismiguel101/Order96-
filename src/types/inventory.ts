export type ItemCategory = 'Producto' | 'Empaque';

export type ItemStatus = 'Disponible' | 'Agotado' | 'En Camino' | 'Bajo Stock' | 'Vendido';

export type InventoryItem = {
  id: string;
  sku: string;
  category: ItemCategory;
  brand: string;
  model: string;
  image_url: string;
  product_url: string;
  supplier: string;
  entry_date: string;
  stock: number;
  unit_cost: number;
  sale_price: number;
  status: ItemStatus;
  created_at?: string;
};

export const DUMMY = "dummy";

export type SaleItem = {
  id: string;
  item_id: string;
  quantity: number;
  sale_price: number;
  unit_cost: number;
  sold_at: string;
  inventory?: {
    sku: string;
    brand: string;
    model: string;
    category: ItemCategory;
  };
};

export type Import = {
  id: string;
  name: string;
  date: string;
  freight: number;
  payment_fee: number;
  customs_clearance: number;
  declared_value: number;
  real_value?: number;
  tax_auto: boolean;
  tax_amount: number;
  local_freight: number;
  notes?: string;
  created_at?: string;
};

export type ImportItem = {
  id: string;
  import_id: string;
  name: string;
  quantity: number;
  unit_cost: number;
  sale_price: number;
  created_at?: string;
};
