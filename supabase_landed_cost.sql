-- ============================================================
-- Order96 — Landed Cost Dashboard Schema
-- ============================================================

-- Drop old investments table
drop table if exists public.investments;

-- ============================================================
-- Imports: header for each shipment/importation
-- ============================================================
create table public.imports (
    id uuid default uuid_generate_v4() primary key,
    name text not null,
    date date default current_date,
    freight numeric(10,2) default 0,
    payment_fee numeric(10,2) default 0,
    customs_clearance numeric(10,2) default 0,
    declared_value numeric(10,2) default 0,
    real_value numeric(10,2) default 0,
    tax_auto boolean default true,
    tax_amount numeric(10,2) default 0,
    local_freight numeric(10,2) default 0,
    notes text,
    created_at timestamptz default now()
);

alter table public.imports enable row level security;
create policy "Allow all imports" on public.imports for all using (true);

-- ============================================================
-- Import Items: line items (SKUs) per import
-- ============================================================
create table public.import_items (
    id uuid default uuid_generate_v4() primary key,
    import_id uuid references public.imports(id) on delete cascade,
    name text not null,
    quantity integer default 1,
    unit_cost numeric(10,2) default 0,
    sale_price numeric(10,2) default 0,
    created_at timestamptz default now()
);

alter table public.import_items enable row level security;
create policy "Allow all import_items" on public.import_items for all using (true);
