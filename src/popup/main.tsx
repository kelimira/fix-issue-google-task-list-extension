import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@elastio/pursuit-ui/tokens.css';
import '@elastio/pursuit-ui/styles.css';
import './popup.css';
import { App } from './App';

const root = document.getElementById('root');
if (root) createRoot(root).render(<StrictMode><App /></StrictMode>);
