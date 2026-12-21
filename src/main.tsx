import { createRoot } from 'react-dom/client';
import './ui/app.css';
import './ui/classPatterns.css';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(<App />);
