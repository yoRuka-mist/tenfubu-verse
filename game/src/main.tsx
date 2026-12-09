import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { installCardArtFallback } from './core/cardArt';

// 拡張カードの絵がまだ無い間は元のカードの絵を出す
installCardArtFallback(import.meta.env.BASE_URL || '/');

ReactDOM.createRoot(document.getElementById('root')!).render(
    // <React.StrictMode>
    <App />
    // </React.StrictMode>,
)
