import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '@/app/App';
import '@/styles/global.css';
import { lerPaleta } from '@/services/preferenciaPaleta';

// Aplica a preferência antes da primeira renderização.
document.documentElement.dataset.cedPalette = lerPaleta();

const elementoRaiz = document.getElementById('root');
if (!elementoRaiz) {
  throw new Error('Elemento #root não encontrado no documento.');
}

createRoot(elementoRaiz).render(
  <StrictMode>
    <App />
  </StrictMode>
);
