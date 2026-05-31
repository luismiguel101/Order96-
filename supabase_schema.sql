-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Create inventory table
create table public.inventory (
    id uuid default uuid_generate_v4() primary key,
    sku text not null unique,
    category text check (category in ('Producto', 'Empaque')),
    brand text,
    model text,
    image_url text,
    product_url text,
    supplier text,
    entry_date date default current_date,
    stock integer default 0,
    unit_cost numeric(10, 2) default 0,
    sale_price numeric(10, 2) default 0,
    status text check (status in ('Disponible', 'Agotado', 'En Camino', 'Bajo Stock')) default 'Disponible',
    created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable Row Level Security (RLS)
alter table public.inventory enable row level security;

-- Create policy to allow all actions for now (you should refine this with Auth)
create policy "Allow all access" on public.inventory for all using (true);

-- Create sales table
create table public.sales (
    id uuid default uuid_generate_v4() primary key,
    item_id uuid references public.inventory(id) on delete set null,
    quantity integer default 1,
    sale_price numeric(10, 2) default 0,
    unit_cost numeric(10, 2) default 0,
    sold_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable Row Level Security (RLS) for sales
alter table public.sales enable row level security;

-- Create policy to allow all actions for now
create policy "Allow all access to sales" on public.sales for all using (true);

