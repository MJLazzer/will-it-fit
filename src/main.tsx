import { createRoot } from 'react-dom/client';
import './solver/highsBrowser';
import './ui/app.css';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(<App />);
