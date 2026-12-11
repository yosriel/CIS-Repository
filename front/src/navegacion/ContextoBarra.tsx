import React, { createContext, useContext } from 'react';

export const ContextoBarra = createContext<(visible: boolean) => void>(() => {});

export function usarBarraNavegacion() {
  return useContext(ContextoBarra);
}
