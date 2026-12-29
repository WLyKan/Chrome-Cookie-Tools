import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.tsx';
import "@/assets/tailwind.css";
import './appearance.css';
import './workbench.css';
import './identity.css';
import './legacy.css';
import './aurora.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
