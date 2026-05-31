import React, { createContext, useContext, useState, useEffect } from 'react';

interface CurrencyContextType {
  exchangeRate: number;
  setExchangeRate: (rate: number) => void;
  formatCurrency: (amount: number, currency: 'USD' | 'PEN') => string;
  convertToPEN: (usdAmount: number) => number;
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [exchangeRate, setExchangeRate] = useState<number>(() => {
    const saved = localStorage.getItem('order96_exchange_rate');
    return saved ? parseFloat(saved) : 3.75; // Default rate
  });

  useEffect(() => {
    localStorage.setItem('order96_exchange_rate', exchangeRate.toString());
  }, [exchangeRate]);

  const formatCurrency = (amount: number, currency: 'USD' | 'PEN') => {
    return new Intl.NumberFormat(currency === 'USD' ? 'en-US' : 'es-PE', {
      style: 'currency',
      currency: currency,
    }).format(amount);
  };

  const convertToPEN = (usdAmount: number) => {
    return usdAmount * exchangeRate;
  };

  return (
    <CurrencyContext.Provider value={{ exchangeRate, setExchangeRate, formatCurrency, convertToPEN }}>
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = () => {
  const context = useContext(CurrencyContext);
  if (!context) throw new Error('useCurrency must be used within a CurrencyProvider');
  return context;
};
