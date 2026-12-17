import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import CloudGate from './CloudGate.jsx';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <CloudGate><App /></CloudGate>
  </React.StrictMode>
);

if ('serviceWorker' in navigator) { window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(error => console.warn('BMS offline shell unavailable:', error))); }
